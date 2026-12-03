"""Tuition cards: what a parent asks for on the public topic checklist.

A submission is saved as a TuitionCard with status NEW and one CardSubject
per subject. Nothing else is created here: Feature 4 reviews a card and,
on approval, numbers it and creates or links the Parent and Student."""

from datetime import time

from django.db import models

from clients.models import YEAR_GROUP_CHOICES, Guardianship

# The checklist offers these years; Year 5 uses the Primary (Year 6) catalog.
CHECKLIST_YEARS = list(range(5, 14))


class CardStatus(models.TextChoices):
    NEW = 'NEW', 'New'
    APPROVED = 'APPROVED', 'Approved'
    REJECTED = 'REJECTED', 'Rejected'


class Place(models.TextChoices):
    AT_LHQ = 'AT_LHQ', 'At LHQ'
    ONLINE = 'ONLINE', 'Online'
    EITHER = 'EITHER', 'Either'


class Paper(models.TextChoices):
    CORE = 'CORE', 'Core'
    EXTENDED = 'EXTENDED', 'Extended'
    NOT_SURE = 'NOT_SURE', 'Not sure'


class Cover(models.TextChoices):
    SELECTED = 'SELECTED', 'Some topics'
    FULL = 'FULL', 'The whole course'
    UNSURE = 'UNSURE', 'Not sure yet'


GRADE_CHOICES = [(g, g) for g in ['A*', 'A', 'B', 'C', 'D', 'E', 'F', 'G', 'U']]



class TimeBracket(models.TextChoices):
    MORNING = 'MORNING', 'Mornings'
    AFTERNOON = 'AFTERNOON', 'Afternoons'


# The hours behind each bracket, in one place: the staff view shows them and
# later tutor matching will use them. Change the hours here only.
TIME_BRACKET_HOURS = {
    TimeBracket.MORNING: (time(8, 0), time(12, 0)),
    TimeBracket.AFTERNOON: (time(12, 0), time(17, 0)),
}


class TuitionCard(models.Model):
    status = models.CharField(max_length=20, choices=CardStatus.choices, default=CardStatus.NEW)
    # TC-0001 style, assigned by Feature 4 at approval (so rejected spam
    # never uses up a number). Blank until then.
    number = models.CharField(max_length=20, blank=True)

    parent_name = models.CharField(max_length=120)
    parent_phone = models.CharField(max_length=30)
    parent_email = models.EmailField(blank=True)
    parent_relationship = models.CharField(max_length=20, choices=Guardianship.Relationship.choices)

    student_name = models.CharField(max_length=120)
    year_group = models.PositiveSmallIntegerField(choices=YEAR_GROUP_CHOICES)
    school = models.CharField(max_length=150, blank=True)
    exam_series = models.CharField(max_length=40, blank=True)

    # Weekday numbers, 0 = Monday ... 6 = Sunday, sorted.
    days = models.JSONField(default=list)
    # TimeBracket values, at least one, in TimeBracket order.
    time_brackets = models.JSONField(default=list)
    place = models.CharField(max_length=20, choices=Place.choices)
    notes = models.TextField(max_length=1000, blank=True)

    # Set by Feature 4 at approval.
    parent = models.ForeignKey('clients.Parent', on_delete=models.SET_NULL, null=True, blank=True, related_name='+')
    student = models.ForeignKey(
        'clients.Student', on_delete=models.SET_NULL, null=True, blank=True, related_name='tuition_cards'
    )

    submitted_at = models.DateTimeField(auto_now_add=True)
    # Salted hash of the submitter's IP (onboarding.throttles.ip_hash), for
    # rate limiting and abuse review. The raw IP is never stored.
    source_ip_hash = models.CharField(max_length=64, blank=True)

    class Meta:
        ordering = ['-submitted_at', '-id']
        indexes = [models.Index(fields=['status', '-submitted_at'], name='card_status_submitted_idx')]

    def __str__(self):
        return f'{self.student_name} (Year {self.year_group}, {self.status})'


class CardSubject(models.Model):
    card = models.ForeignKey(TuitionCard, on_delete=models.CASCADE, related_name='subjects')
    subject = models.ForeignKey('academics.Subject', on_delete=models.PROTECT, related_name='+')
    # Blank when the subject has no Core/Extended papers.
    paper = models.CharField(max_length=20, choices=Paper.choices, blank=True)
    cover = models.CharField(max_length=20, choices=Cover.choices)
    # "All of a chapter" is stored as every topic of it (Core ones only for
    # a Core paper). Empty unless cover is SELECTED.
    topics = models.ManyToManyField('academics.Topic', blank=True, related_name='+')
    # Topics the parent typed that are not on the list (at most 10).
    custom_topics = models.JSONField(default=list, blank=True)
    latest_grade = models.CharField(max_length=2, choices=GRADE_CHOICES, blank=True)
    note = models.TextField(max_length=500, blank=True)
    order = models.PositiveSmallIntegerField(default=0)

    class Meta:
        ordering = ['card', 'order', 'id']
        constraints = [models.UniqueConstraint(fields=['card', 'subject'], name='unique_subject_per_card')]

    def __str__(self):
        return f'{self.card_id}: {self.subject}'
