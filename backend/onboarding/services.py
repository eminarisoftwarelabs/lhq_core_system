"""Business rules for the public topic checklist and tuition cards.

- catalog(): what the public form may offer (levels, subjects, topics).
- form_token() / bot_reason(): the hidden bot check.
- describe_brackets(): time brackets with their hours.
- check_subjects(): the catalog rules a submission must follow.
- submit_checklist(): saves a card with its subjects and notifies staff.
- topics_by_chapter(): a card subject's topics for the staff view."""

import logging
import time

from django.core import signing
from django.core.cache import cache
from django.db import transaction
from django.db.models import Prefetch

from academics.models import Level, Subject, Topic
from accounts.models import User
from core.services import notify

from .models import CHECKLIST_YEARS, TIME_BRACKET_HOURS, CardSubject, Cover, Paper, TimeBracket, TuitionCard

logger = logging.getLogger('onboarding.checklist')

CATALOG_CACHE_KEY = 'onboarding:checklist-catalog:v2'
CATALOG_CACHE_SECONDS = 5 * 60

# A human takes longer than this between opening the page and submitting.
MIN_FILL_SECONDS = 5
TOKEN_SALT = 'onboarding.checklist.started'

MAX_SUBJECTS = 10
MAX_CUSTOM_TOPICS = 10
CUSTOM_TOPIC_MAX_LENGTH = 120

STAFF_ROLES = ['ADMIN', 'OWNER', 'SYS_ADMIN']


# -- catalog -------------------------------------------------------------------


def _build_catalog():
    years = set(CHECKLIST_YEARS)
    levels = (
        Level.objects.filter(is_active=True)
        .prefetch_related(
            Prefetch(
                'subjects',
                queryset=Subject.objects.filter(is_active=True)
                .order_by('name')
                .prefetch_related(Prefetch('topics', queryset=Topic.objects.order_by('order', 'id'))),
            )
        )
        .order_by('order', 'name')
    )
    out = []
    for level in levels:
        level_years = sorted(y for y in level.year_groups if y in years)
        if not level_years:
            continue
        out.append(
            {
                'id': level.pk,
                'name': level.name,
                'year_groups': level_years,
                'subjects': [
                    {
                        'id': s.pk,
                        'name': s.name,
                        'code': s.code,
                        'has_paper': s.has_paper,
                        'topics': [
                            {
                                'id': t.pk,
                                'chapter': t.chapter,
                                'number': t.number,
                                'name': t.name,
                                'extended_only': t.extended_only,
                                'order': t.order,
                            }
                            for t in s.topics.all()
                        ],
                    }
                    for s in level.subjects.all()
                ],
            }
        )
    return {'year_groups': CHECKLIST_YEARS, 'levels': out, 'time_brackets': describe_brackets(TimeBracket.values)}


def describe_brackets(values):
    """[{value, label, from, to}] for the given TimeBracket values, hours
    from TIME_BRACKET_HOURS ("08:00"). Unknown values are skipped."""
    out = []
    for value in values:
        if value not in TIME_BRACKET_HOURS:
            continue
        start, end = TIME_BRACKET_HOURS[value]
        out.append(
            {
                'value': value,
                'label': TimeBracket(value).label,
                'from': start.strftime('%H:%M'),
                'to': end.strftime('%H:%M'),
            }
        )
    return out


def catalog():
    """The public catalog, cached for a few minutes. Only the curriculum:
    no tutors, students, prices or anything else."""
    return cache.get_or_set(CATALOG_CACHE_KEY, _build_catalog, CATALOG_CACHE_SECONDS)


# -- bot check -----------------------------------------------------------------


def form_token(now=None):
    """A signed "the page opened at" stamp, handed out with the catalog and
    sent back as `started_at`. Signed by the server, so neither a forged
    value nor a wrong clock on the parent's phone can fake or fail it."""
    return signing.dumps({'t': now if now is not None else time.time()}, salt=TOKEN_SALT)


def bot_reason(website, started_at, now=None):
    """Why this submission looks automated, or None. Bots get the same
    201 as everyone; they are logged and not saved."""
    if website:
        return 'honeypot'
    try:
        opened = float(signing.loads(started_at or '', salt=TOKEN_SALT)['t'])
    except (signing.BadSignature, KeyError, TypeError, ValueError):
        return 'bad token'
    if (now if now is not None else time.time()) - opened < MIN_FILL_SECONDS:
        return 'too fast'
    return None


# -- validation ----------------------------------------------------------------


def check_subjects(year, rows):
    """Catalog rules for the submitted subjects. `rows` are dicts with
    `subject` (id), `paper`, `cover`, `topics` (ids), `custom_topics`.
    Returns (rows with `subject` and `topics` resolved to objects and the
    paper and topics normalised, errors) where errors is a list of
    per-row error dicts, or None when all is well."""
    ids = [r['subject'] for r in rows]
    subjects = {
        s.pk: s
        for s in Subject.objects.filter(pk__in=ids, is_active=True, level__is_active=True).select_related('level')
    }
    topic_ids = {t for r in rows for t in r['topics']}
    topics = {t.pk: t for t in Topic.objects.filter(pk__in=topic_ids)}

    errors, clean, seen, failed = [], [], set(), False
    for row in rows:
        problems = {}
        subject = subjects.get(row['subject'])
        if subject is None:
            problems['subject'] = ['Unknown subject.']
        elif year not in subject.level.year_groups:
            problems['subject'] = [f'{subject.display_name} is not offered for Year {year}.']
        elif subject.pk in seen:
            problems['subject'] = ['This subject is listed twice.']
        if subject is not None:
            seen.add(subject.pk)

        paper = row['paper']
        if subject is not None and not problems:
            if subject.has_paper:
                paper = paper or Paper.NOT_SURE
            elif paper:
                problems['paper'] = ['This subject has no Core or Extended paper.']

        chosen = []
        custom = row['custom_topics']
        if row['cover'] == Cover.SELECTED:
            for tid in dict.fromkeys(row['topics']):
                topic = topics.get(tid)
                if topic is None or subject is None or topic.subject_id != subject.pk:
                    problems.setdefault('topics', []).append(f'Topic {tid} is not part of this subject.')
                elif paper == Paper.CORE and topic.extended_only:
                    problems.setdefault('topics', []).append(f'"{topic.name}" is Extended only.')
                else:
                    chosen.append(topic)
            if not chosen and not custom and 'topics' not in problems:
                problems['topics'] = ['Tick at least one topic, or type one in.']
        else:
            # The whole course, or not sure yet: nothing to tick.
            custom = []

        errors.append(problems)
        failed = failed or bool(problems)
        clean.append({**row, 'subject': subject, 'paper': paper, 'topics': chosen, 'custom_topics': custom})
    return clean, (errors if failed else None)


# -- saving --------------------------------------------------------------------


def staff_to_notify():
    return list(User.objects.filter(is_active=True, role__in=STAFF_ROLES))


def card_link(card):
    return f'/tuition-cards/{card.pk}'


def new_card_message(card):
    # student_name is at most 120 characters, so this is well under 255.
    return f'New topic checklist: {card.student_name} (Year {card.year_group})'


@transaction.atomic
def submit_checklist(data, subjects, source_ip_hash=''):
    """Saves a validated submission as a NEW tuition card with its
    subjects, then tells staff. `subjects` come from check_subjects."""
    card = TuitionCard.objects.create(**data, source_ip_hash=source_ip_hash)
    for order, row in enumerate(subjects):
        cs = CardSubject.objects.create(
            card=card,
            subject=row['subject'],
            paper=row['paper'],
            cover=row['cover'],
            custom_topics=row['custom_topics'],
            latest_grade=row['latest_grade'],
            note=row['note'],
            order=order,
        )
        cs.topics.set(row['topics'])
    notify(staff_to_notify(), new_card_message(card), card_link(card))
    return card


# -- reading -------------------------------------------------------------------


def topics_by_chapter(card_subject):
    """The ticked topics grouped by chapter in syllabus order:
    [{chapter, whole, topics}]. `whole` is true when every topic of a
    named chapter the paper allows is ticked."""
    ticked = sorted(card_subject.topics.all(), key=lambda t: (t.order, t.pk))
    if not ticked:
        return []
    core = card_subject.paper == Paper.CORE
    allowed = {}
    for topic in card_subject.subject.topics.all():
        if not (core and topic.extended_only):
            allowed.setdefault(topic.chapter, set()).add(topic.pk)
    groups = {}
    for topic in ticked:
        groups.setdefault(topic.chapter, []).append(topic)
    return [
        {
            'chapter': chapter,
            'whole': bool(chapter) and {t.pk for t in items} >= allowed.get(chapter, set()),
            'topics': [
                {'id': t.pk, 'number': t.number, 'name': t.name, 'extended_only': t.extended_only} for t in items
            ],
        }
        for chapter, items in groups.items()
    ]
