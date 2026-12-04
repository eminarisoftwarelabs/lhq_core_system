"""Feature 3: the public topic checklist and the staff tuition card views,
including every item of the brief's security checklist."""

import json
import time
from unittest import mock

from django.core.cache import cache
from django.test import TestCase
from rest_framework.test import APIClient

from academics.models import Level, Subject, Topic
from accounts.models import Role, User
from clients.models import Parent, Student
from core.models import Notification
from onboarding import services
from onboarding.models import CardStatus, CardSubject, TuitionCard

URL = '/api/public/checklist/'
CATALOG = '/api/public/checklist/catalog/'


def user(role, email=None):
    return User.objects.create_user(email=email or f'{role.lower()}@lhq.test', full_name=role.title(), role=role)


def old_token(seconds_ago=60):
    return services.form_token(now=time.time() - seconds_ago)


class Base(TestCase):
    def setUp(self):
        cache.clear()
        self.client = APIClient()
        igcse = Level.objects.get(name='IGCSE')
        self.primary = Level.objects.get(name='Primary (Year 6)')
        self.maths = Subject.objects.create(level=igcse, name='Mathematics', code='0580', has_paper=True)
        self.number = [
            Topic.objects.create(subject=self.maths, chapter='Number', number=f'1.{i}', name=f'Number {i}', order=i)
            for i in range(1, 4)
        ]
        self.surds = Topic.objects.create(
            subject=self.maths, chapter='Number', number='1.18', name='Surds', extended_only=True, order=4
        )
        self.algebra = Topic.objects.create(subject=self.maths, chapter='Algebra', number='2.1', name='Algebra 1', order=5)
        self.physics = Subject.objects.create(level=igcse, name='Physics', code='0625', has_paper=True)
        self.forces = Topic.objects.create(subject=self.physics, name='Forces', order=1)
        self.accounting = Subject.objects.create(level=igcse, name='Accounting', code='0452')
        self.primary_maths = Subject.objects.create(level=self.primary, name='Mathematics', code='0096')
        self.retired = Subject.objects.create(level=igcse, name='Latin', is_active=False)

    def body(self, **overrides):
        data = {
            'website': '',
            'started_at': old_token(),
            'parent_name': 'Chikondi Phiri',
            'parent_phone': '+265 991 234 567',
            'parent_email': '',
            'parent_relationship': 'MOTHER',
            'student_name': 'Thoko Phiri',
            'year_group': 10,
            'school': 'Bishop Mackenzie',
            'exam_series': 'May/June 2027',
            'subjects': [
                {
                    'subject': self.maths.pk,
                    'paper': 'CORE',
                    'cover': 'SELECTED',
                    'topics': [t.pk for t in self.number],
                    'custom_topics': ['Bearings'],
                    'latest_grade': 'C',
                    'note': 'Struggles with algebra',
                },
                {'subject': self.physics.pk, 'paper': 'EXTENDED', 'cover': 'FULL', 'topics': [self.forces.pk]},
                {'subject': self.accounting.pk, 'cover': 'UNSURE'},
            ],
            'days': [2, 0, 0],
            'time_brackets': ['AFTERNOON', 'MORNING'],
            'place': 'EITHER',
            'notes': 'Away the last week of December.',
        }
        data.update(overrides)
        return data

    def post(self, data, ip='10.0.0.1'):
        return self.client.post(URL, data, format='json', REMOTE_ADDR=ip)

    def subject_errors(self, resp, index=0):
        self.assertEqual(resp.status_code, 400, resp.data)
        return resp.data['subjects'][index]


class SubmitTests(Base):
    def test_a_valid_checklist_saves_a_new_card_exactly_as_sent(self):
        admin, owner, sys_admin = user(Role.ADMIN), user(Role.OWNER), user(Role.SYS_ADMIN)
        tutor = user(Role.TUTOR)
        resp = self.post(self.body())
        self.assertEqual((resp.status_code, resp.data), (201, {'status': 'received'}))

        card = TuitionCard.objects.get()
        self.assertEqual((card.status, card.number), (CardStatus.NEW, ''))
        self.assertEqual((card.student_name, card.year_group, card.parent_relationship), ('Thoko Phiri', 10, 'MOTHER'))
        self.assertEqual(card.days, [0, 2])
        self.assertIsNone(card.parent)
        self.assertIsNone(card.student)
        self.assertEqual(len(card.source_ip_hash), 64)
        self.assertNotIn('10.0.0.1', card.source_ip_hash)
        self.assertFalse(Parent.objects.exists() or Student.objects.exists())

        maths, physics, accounting = card.subjects.all()
        self.assertEqual((maths.paper, maths.cover, maths.latest_grade), ('CORE', 'SELECTED', 'C'))
        # Brackets are stored in day order, whatever order they were sent in.
        self.assertEqual(card.time_brackets, ['MORNING', 'AFTERNOON'])
        self.assertEqual(set(maths.topics.all()), set(self.number))
        self.assertEqual(maths.custom_topics, ['Bearings'])
        # Whole course and Not sure: anything ticked is cleared.
        self.assertEqual((physics.cover, physics.topics.count()), ('FULL', 0))
        self.assertEqual((accounting.paper, accounting.cover), ('', 'UNSURE'))

        notes = Notification.objects.all()
        self.assertEqual({n.recipient for n in notes}, {admin, owner, sys_admin})
        self.assertNotIn(tutor, [n.recipient for n in notes])
        self.assertEqual(notes[0].message, 'New topic checklist: Thoko Phiri (Year 10)')
        self.assertEqual(notes[0].link, f'/tuition-cards/{card.pk}')

    def test_a_paper_subject_with_no_paper_chosen_is_not_sure(self):
        self.post(self.body(subjects=[{'subject': self.physics.pk, 'cover': 'UNSURE'}]))
        self.assertEqual(CardSubject.objects.get().paper, 'NOT_SURE')

    def test_the_longest_names_still_make_a_notification(self):
        user(Role.ADMIN)
        resp = self.post(self.body(student_name='S' * 120))
        self.assertEqual(resp.status_code, 201, resp.data)
        self.assertLessEqual(len(Notification.objects.get().message), 255)

    def test_a_year_5_student_gets_the_primary_subjects(self):
        resp = self.post(self.body(year_group=5, subjects=[{'subject': self.primary_maths.pk, 'cover': 'FULL'}]))
        self.assertEqual(resp.status_code, 201, resp.data)
        self.assertIn(5, Level.objects.get(name='Primary (Year 6)').year_groups)


class ValidationTests(Base):
    def test_parent_and_student_details_are_required(self):
        for field in ['parent_name', 'parent_phone', 'parent_relationship', 'student_name', 'year_group']:
            data = self.body()
            del data[field]
            resp = self.post(data)
            self.assertEqual(resp.status_code, 400, field)
            self.assertIn(field, resp.data)
        self.assertFalse(TuitionCard.objects.exists())

    def test_years_5_to_13_only(self):
        for year in [4, 14, '10a', None]:
            self.assertIn('year_group', self.post(self.body(year_group=year)).data, year)

    def test_phone_rules(self):
        for bad in ['12345678', '1' * 16, '0991-234-567', '++265991234567', '265 99x 234']:
            self.assertIn('parent_phone', self.post(self.body(parent_phone=bad)).data, bad)
        for good in ['0991234567', '+265991234567', '099 123 4567']:
            self.assertEqual(self.post(self.body(parent_phone=good), ip=good).status_code, 201, good)

    def test_lengths_and_choices(self):
        cases = {
            'parent_name': 'x' * 121,
            'parent_email': 'not-an-email',
            'parent_relationship': 'AUNT',
            'school': 'x' * 151,
            'exam_series': 'x' * 41,
            'notes': 'x' * 1001,
            'place': 'HOME',
        }
        for field, value in cases.items():
            self.assertIn(field, self.post(self.body(**{field: value})).data, field)

    def test_days_and_time_brackets(self):
        self.assertIn('days', self.post(self.body(days=[])).data)
        self.assertIn('days', self.post(self.body(days=[7])).data)
        for bad in [[], None, 'MORNING', ['EVENING'], ['morning'], ['MORNING', 'MORNING'], ['MORNING', 'AFTERNOON', 'MORNING']]:
            self.assertIn('time_brackets', self.post(self.body(time_brackets=bad)).data, bad)
        data = self.body()
        del data['time_brackets']
        self.assertIn('time_brackets', self.post(data).data)
        self.assertFalse(TuitionCard.objects.exists())
        for good in [['MORNING'], ['AFTERNOON']]:
            self.assertEqual(self.post(self.body(time_brackets=good), ip=good[0]).status_code, 201, good)
        self.assertEqual(sorted(c.time_brackets for c in TuitionCard.objects.all()), [['AFTERNOON'], ['MORNING']])

    def test_the_old_time_window_and_grade_details_are_not_stored(self):
        row = {'subject': self.accounting.pk, 'cover': 'UNSURE', 'latest_grade': 'B', 'grade_basis': 'Mock exam', 'grade_month': '2026-11'}
        resp = self.post(self.body(subjects=[row], time_from='15:00', time_to='18:00'))
        self.assertEqual(resp.status_code, 201, resp.data)
        cs = CardSubject.objects.get()
        self.assertEqual(cs.latest_grade, 'B')
        self.assertFalse(hasattr(cs, 'grade_basis') or hasattr(cs, 'grade_month'))
        self.assertFalse(hasattr(cs.card, 'time_from') or hasattr(cs.card, 'time_to'))

    def test_one_to_ten_subjects_without_duplicates(self):
        self.assertIn('subjects', self.post(self.body(subjects=[])).data)
        many = [{'subject': self.accounting.pk, 'cover': 'UNSURE'}] * 11
        self.assertIn('subjects', self.post(self.body(subjects=many)).data)
        twice = [{'subject': self.accounting.pk, 'cover': 'UNSURE'}] * 2
        self.assertEqual(self.post(self.body(subjects=twice)).data['subjects'], ['Each subject can be listed only once.'])

    def test_unknown_inactive_and_wrong_level_subjects(self):
        for sid in [999999, self.retired.pk, self.primary_maths.pk]:
            errors = self.subject_errors(self.post(self.body(subjects=[{'subject': sid, 'cover': 'UNSURE'}])))
            self.assertIn('subject', errors)
        msg = self.subject_errors(self.post(self.body(subjects=[{'subject': self.primary_maths.pk, 'cover': 'FULL'}])))
        self.assertEqual(msg['subject'], ['Primary (Year 6) Mathematics is not offered for Year 10.'])

    def test_paper_only_for_subjects_that_have_one(self):
        errors = self.subject_errors(
            self.post(self.body(subjects=[{'subject': self.accounting.pk, 'paper': 'CORE', 'cover': 'UNSURE'}]))
        )
        self.assertIn('paper', errors)

    def test_topics_must_belong_to_the_subject(self):
        row = {'subject': self.maths.pk, 'cover': 'SELECTED', 'topics': [self.forces.pk]}
        self.assertIn('topics', self.subject_errors(self.post(self.body(subjects=[row]))))
        row['topics'] = [999999]
        self.assertIn('topics', self.subject_errors(self.post(self.body(subjects=[row]))))

    def test_extended_topics_are_refused_with_core_but_fine_otherwise(self):
        row = {'subject': self.maths.pk, 'paper': 'CORE', 'cover': 'SELECTED', 'topics': [self.surds.pk]}
        self.assertEqual(self.subject_errors(self.post(self.body(subjects=[row])))['topics'], ['"Surds" is Extended only.'])
        for paper in ['EXTENDED', 'NOT_SURE']:
            resp = self.post(self.body(subjects=[{**row, 'paper': paper}]), ip=paper)
            self.assertEqual(resp.status_code, 201, resp.data)

    def test_some_topics_needs_a_topic_or_a_typed_one(self):
        row = {'subject': self.maths.pk, 'cover': 'SELECTED', 'topics': [], 'custom_topics': ['  ']}
        self.assertIn('topics', self.subject_errors(self.post(self.body(subjects=[row]))))
        row['custom_topics'] = ['Bearings']
        self.assertEqual(self.post(self.body(subjects=[row])).status_code, 201)

    def test_custom_topics_limits(self):
        row = {'subject': self.maths.pk, 'cover': 'SELECTED', 'custom_topics': ['x'] * 11}
        self.assertIn('custom_topics', self.subject_errors(self.post(self.body(subjects=[row]))))
        row['custom_topics'] = ['x' * 121]
        self.assertIn('custom_topics', self.subject_errors(self.post(self.body(subjects=[row]))))

    def test_latest_grade_is_optional_and_from_the_list(self):
        row = {'subject': self.accounting.pk, 'cover': 'UNSURE', 'latest_grade': 'H'}
        self.assertIn('latest_grade', self.subject_errors(self.post(self.body(subjects=[row]))))
        row['latest_grade'] = ''
        self.assertEqual(self.post(self.body(subjects=[row])).status_code, 201)

    def test_wrong_types_are_refused(self):
        self.assertEqual(self.post(self.body(subjects='maths')).status_code, 400)
        self.assertEqual(self.post(self.body(days='Monday')).status_code, 400)
        self.assertEqual(self.client.post(URL, '[1, 2]', content_type='application/json').status_code, 400)


class SecurityTests(Base):
    def test_public_endpoints_accept_only_their_methods(self):
        for method in ['get', 'put', 'patch', 'delete']:
            self.assertEqual(getattr(self.client, method)(URL).status_code, 405, method)
        for method in ['post', 'put', 'patch', 'delete']:
            self.assertEqual(getattr(self.client, method)(CATALOG).status_code, 405, method)
        self.assertEqual(self.client.get(f'{URL}1/').status_code, 404)

    def test_a_bad_token_header_does_not_block_the_public_form(self):
        self.client.credentials(HTTP_AUTHORIZATION='Bearer expired.or.junk')
        self.assertEqual(self.client.get(CATALOG).status_code, 200)
        self.assertEqual(self.post(self.body()).status_code, 201)

    def test_the_catalog_is_only_the_curriculum(self):
        user(Role.TUTOR)
        self.post(self.body())
        data = self.client.get(CATALOG).data
        self.assertEqual(data['year_groups'], list(range(5, 14)))
        self.assertEqual(set(data), {'year_groups', 'levels', 'time_brackets', 'form_token'})
        self.assertEqual(
            data['time_brackets'],
            [
                {'value': 'MORNING', 'label': 'Mornings', 'from': '08:00', 'to': '12:00'},
                {'value': 'AFTERNOON', 'label': 'Afternoons', 'from': '12:00', 'to': '17:00'},
            ],
        )
        level = next(lv for lv in data['levels'] if lv['name'] == 'IGCSE')
        self.assertEqual(set(level), {'id', 'name', 'year_groups', 'subjects'})
        maths = next(s for s in level['subjects'] if s['name'] == 'Mathematics')
        self.assertEqual(set(maths), {'id', 'name', 'code', 'has_paper', 'topics'})
        self.assertEqual(set(maths['topics'][0]), {'id', 'chapter', 'number', 'name', 'extended_only', 'order'})
        self.assertNotIn('Latin', [s['name'] for s in level['subjects']])
        primary = next(lv for lv in data['levels'] if lv['name'] == 'Primary (Year 6)')
        self.assertEqual(primary['year_groups'], [5, 6])
        text = json.dumps(data)
        for private in ['Thoko', 'Chikondi', '991', 'tutor@lhq.test', 'price']:
            self.assertNotIn(private, text)

    def test_the_catalog_is_cached_but_the_token_is_fresh(self):
        first = self.client.get(CATALOG)
        with self.assertNumQueries(0):
            second = self.client.get(CATALOG)
        self.assertEqual(first.data['levels'], second.data['levels'])
        self.assertEqual(second['Cache-Control'], 'no-store')

    def test_honeypot_and_too_fast_get_201_and_save_nothing(self):
        user(Role.ADMIN)
        with self.assertLogs('onboarding.checklist', 'WARNING') as logs:
            for data in [
                self.body(website='http://spam.example'),
                self.body(started_at=old_token(seconds_ago=2)),
                self.body(started_at='forged'),
                self.body(started_at=''),
            ]:
                resp = self.post(data)
                self.assertEqual((resp.status_code, resp.data), (201, {'status': 'received'}))
        self.assertFalse(TuitionCard.objects.exists())
        self.assertFalse(Notification.objects.exists())
        self.assertEqual(len(logs.output), 4)
        self.assertIn('honeypot', logs.output[0])
        self.assertIn('too fast', logs.output[1])

    def test_rate_limit_is_429_after_5_an_hour_from_one_ip(self):
        for _ in range(5):
            self.assertEqual(self.post(self.body()).status_code, 201)
        self.assertEqual(self.post(self.body()).status_code, 429)
        self.assertEqual(TuitionCard.objects.count(), 5)
        # Another address is not affected, and mistakes never count.
        self.assertEqual(self.post(self.body(), ip='10.0.0.2').status_code, 201)
        for _ in range(6):
            self.assertEqual(self.post(self.body(days=[]), ip='10.0.0.3').status_code, 400)
        self.assertEqual(self.post(self.body(), ip='10.0.0.3').status_code, 201)

    def test_the_limit_lifts_after_an_hour(self):
        now = time.time()
        with mock.patch('rest_framework.throttling.SimpleRateThrottle.timer', return_value=now):
            for _ in range(5):
                self.post(self.body())
            self.assertEqual(self.post(self.body()).status_code, 429)
        with mock.patch('rest_framework.throttling.SimpleRateThrottle.timer', return_value=now + 3601):
            self.assertEqual(self.post(self.body()).status_code, 201)

    def test_oversize_bodies_are_refused(self):
        resp = self.post(self.body(notes='x' * (21 * 1024)))
        self.assertEqual(resp.status_code, 413)
        self.assertFalse(TuitionCard.objects.exists())

    def test_existence_of_a_parent_or_student_is_never_revealed(self):
        Student.objects.create(student_number='STU-1', full_name='Thoko Phiri')
        Parent.objects.create(full_name='Chikondi Phiri', phone='+265 991 234 567')
        self.assertEqual(self.post(self.body()).data, {'status': 'received'})


class StaffTests(Base):
    def setUp(self):
        super().setUp()
        self.post(self.body())
        self.card = TuitionCard.objects.get()

    def as_(self, who):
        client = APIClient()
        if who is not None:
            client.force_authenticate(who)
        return client

    def test_tutors_and_anonymous_cannot_reach_tuition_cards(self):
        for who, code in [(None, 401), (user(Role.TUTOR), 403)]:
            client = self.as_(who)
            self.assertEqual(client.get('/api/tuition-cards/').status_code, code)
            self.assertEqual(client.get(f'/api/tuition-cards/{self.card.pk}/').status_code, code)

    def test_staff_list_newest_first_with_counts(self):
        self.post(self.body(student_name='Grace Banda', subjects=[{'subject': self.accounting.pk, 'cover': 'FULL'}]))
        for role in [Role.ADMIN, Role.OWNER, Role.SYS_ADMIN]:
            rows = self.as_(user(role)).get('/api/tuition-cards/?status=NEW').data
            self.assertEqual([r['student_name'] for r in rows], ['Grace Banda', 'Thoko Phiri'])
            self.assertEqual(rows[1]['subjects_count'], 3)
            self.assertEqual(rows[1]['parent_phone'], '+265 991 234 567')
            self.assertEqual(rows[1]['status'], 'NEW')
        staff = self.as_(User.objects.get(role=Role.ADMIN))
        self.assertEqual(staff.get('/api/tuition-cards/?status=APPROVED').data, [])
        self.assertEqual(staff.get('/api/tuition-cards/?status=MAYBE').status_code, 400)

    def test_detail_shows_exactly_what_was_sent_with_chapters(self):
        staff = self.as_(user(Role.ADMIN))
        data = staff.get(f'/api/tuition-cards/{self.card.pk}/').data
        self.assertEqual((data['student_name'], data['days'], data['place']), ('Thoko Phiri', [0, 2], 'EITHER'))
        self.assertEqual(
            data['time_brackets'],
            [
                {'value': 'MORNING', 'label': 'Mornings', 'from': '08:00', 'to': '12:00'},
                {'value': 'AFTERNOON', 'label': 'Afternoons', 'from': '12:00', 'to': '17:00'},
            ],
        )
        self.assertNotIn('time_from', data)
        self.assertNotIn('source_ip_hash', data)
        maths = data['subjects'][0]
        self.assertEqual(maths['subject']['display_name'], 'IGCSE Mathematics')
        # Core: all three Core topics of Number ticked is the whole chapter.
        self.assertEqual(maths['chapters'][0]['chapter'], 'Number')
        self.assertTrue(maths['chapters'][0]['whole'])
        self.assertEqual([t['number'] for t in maths['chapters'][0]['topics']], ['1.1', '1.2', '1.3'])
        self.assertEqual(maths['custom_topics'], ['Bearings'])
        self.assertEqual(maths['latest_grade'], 'C')
        self.assertNotIn('grade_basis', maths)
        self.assertNotIn('grade_month', maths)
        self.assertEqual(data['subjects'][1]['chapters'], [])
        self.assertEqual(staff.get('/api/tuition-cards/999999/').status_code, 404)

    def test_a_chapter_is_only_whole_with_every_allowed_topic(self):
        row = {'subject': self.maths.pk, 'paper': 'EXTENDED', 'cover': 'SELECTED', 'topics': [t.pk for t in self.number]}
        self.post(self.body(subjects=[row]), ip='10.9.9.9')
        card = TuitionCard.objects.latest('id')
        chapters = services.topics_by_chapter(card.subjects.get())
        # Extended: Surds is part of Number too, and it was not ticked.
        self.assertFalse(chapters[0]['whole'])

    def test_only_get(self):
        staff = self.as_(user(Role.ADMIN))
        self.assertEqual(staff.post('/api/tuition-cards/', {}).status_code, 405)
        self.assertEqual(staff.delete(f'/api/tuition-cards/{self.card.pk}/').status_code, 405)


class TimeBracketTests(TestCase):
    def test_the_hours_come_from_one_constant(self):
        from datetime import time as t

        with mock.patch.dict(services.TIME_BRACKET_HOURS, {'MORNING': (t(7, 30), t(11, 0))}):
            self.assertEqual(services.describe_brackets(['MORNING'])[0]['from'], '07:30')
        self.assertEqual(services.describe_brackets(['NIGHT', 'AFTERNOON'])[0]['value'], 'AFTERNOON')
