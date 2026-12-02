import re

from rest_framework import serializers

from clients.models import Guardianship

from . import services
from .models import (
    CHECKLIST_YEARS,
    GRADE_BASIS_CHOICES,
    GRADE_CHOICES,
    CardSubject,
    Cover,
    Paper,
    Place,
    TuitionCard,
)

PHONE_RE = re.compile(r'^\+?[0-9 ]+$')


class CustomTopicField(serializers.CharField):
    def __init__(self, **kwargs):
        super().__init__(max_length=services.CUSTOM_TOPIC_MAX_LENGTH, allow_blank=True, **kwargs)


class CardSubjectInput(serializers.Serializer):
    subject = serializers.IntegerField()
    paper = serializers.ChoiceField(choices=Paper.choices, required=False, allow_blank=True, default='')
    cover = serializers.ChoiceField(choices=Cover.choices)
    topics = serializers.ListField(child=serializers.IntegerField(), required=False, default=list, max_length=500)
    custom_topics = serializers.ListField(
        child=CustomTopicField(), required=False, default=list, max_length=services.MAX_CUSTOM_TOPICS
    )
    latest_grade = serializers.ChoiceField(choices=GRADE_CHOICES, required=False, allow_blank=True, default='')
    grade_basis = serializers.ChoiceField(choices=GRADE_BASIS_CHOICES, required=False, allow_blank=True, default='')
    # "YYYY-MM"; stored as the first of that month.
    grade_month = serializers.RegexField(r'^\d{4}-(0[1-9]|1[0-2])$', required=False, allow_blank=True, default='')
    note = serializers.CharField(max_length=500, required=False, allow_blank=True, default='')

    def validate_custom_topics(self, value):
        return list(dict.fromkeys(t.strip() for t in value if t.strip()))

    def validate(self, attrs):
        month = attrs['grade_month']
        if not attrs['latest_grade']:
            if attrs['grade_basis'] or month:
                raise serializers.ValidationError({'latest_grade': ['Choose the grade first.']})
            attrs['grade_month'] = None
            return attrs
        if month:
            from datetime import date

            first = date(int(month[:4]), int(month[5:]), 1)
            earliest, latest = services.month_window()
            if not earliest <= first <= latest:
                raise serializers.ValidationError({'grade_month': ['Choose a month from the last 18 months.']})
            attrs['grade_month'] = first
        else:
            attrs['grade_month'] = None
        return attrs


class ChecklistSubmitSerializer(serializers.Serializer):
    """The public checklist. Shape and types here; catalog rules in
    services.check_subjects."""

    # Bot check: `website` is a hidden field people never fill in;
    # `started_at` is the token the catalog handed out on page open.
    website = serializers.CharField(required=False, allow_blank=True, default='', max_length=200)
    started_at = serializers.CharField(required=False, allow_blank=True, default='', max_length=200)

    parent_name = serializers.CharField(max_length=120)
    parent_phone = serializers.CharField(max_length=30)
    parent_email = serializers.EmailField(required=False, allow_blank=True, default='')
    parent_relationship = serializers.ChoiceField(choices=Guardianship.Relationship.choices)

    student_name = serializers.CharField(max_length=120)
    year_group = serializers.ChoiceField(choices=[(y, f'Year {y}') for y in CHECKLIST_YEARS])
    school = serializers.CharField(max_length=150, required=False, allow_blank=True, default='')
    exam_series = serializers.CharField(max_length=40, required=False, allow_blank=True, default='')

    subjects = serializers.ListField(
        child=CardSubjectInput(), min_length=1, max_length=services.MAX_SUBJECTS, allow_empty=False
    )

    days = serializers.ListField(
        child=serializers.IntegerField(min_value=0, max_value=6), min_length=1, max_length=7, allow_empty=False
    )
    time_from = serializers.TimeField()
    time_to = serializers.TimeField()
    place = serializers.ChoiceField(choices=Place.choices)
    notes = serializers.CharField(max_length=1000, required=False, allow_blank=True, default='')

    def validate_parent_phone(self, value):
        value = value.strip()
        digits = sum(c.isdigit() for c in value)
        if not PHONE_RE.match(value) or not 9 <= digits <= 15:
            raise serializers.ValidationError('Use digits only (spaces and a leading + are fine), 9 to 15 digits.')
        return value

    def validate_days(self, value):
        return sorted(set(value))

    def validate(self, attrs):
        if attrs['time_from'] >= attrs['time_to']:
            raise serializers.ValidationError({'time_to': ['Must be after the start time.']})
        if len({row['subject'] for row in attrs['subjects']}) != len(attrs['subjects']):
            raise serializers.ValidationError({'subjects': ['Each subject can be listed only once.']})
        subjects, errors = services.check_subjects(attrs['year_group'], attrs['subjects'])
        if errors:
            raise serializers.ValidationError({'subjects': errors})
        attrs['subjects'] = subjects
        return attrs


# -- staff ---------------------------------------------------------------------


class TuitionCardListSerializer(serializers.ModelSerializer):
    subjects_count = serializers.IntegerField(read_only=True)

    class Meta:
        model = TuitionCard
        fields = [
            'id',
            'number',
            'status',
            'student_name',
            'year_group',
            'subjects_count',
            'parent_name',
            'parent_phone',
            'submitted_at',
        ]
        read_only_fields = fields


class CardSubjectSerializer(serializers.ModelSerializer):
    subject = serializers.SerializerMethodField()
    chapters = serializers.SerializerMethodField()

    class Meta:
        model = CardSubject
        fields = [
            'id',
            'subject',
            'paper',
            'cover',
            'chapters',
            'custom_topics',
            'latest_grade',
            'grade_basis',
            'grade_month',
            'note',
        ]
        read_only_fields = fields

    def get_subject(self, obj):
        s = obj.subject
        return {
            'id': s.pk,
            'name': s.name,
            'code': s.code,
            'level_name': s.level.name,
            'display_name': s.display_name,
            'has_paper': s.has_paper,
        }

    def get_chapters(self, obj):
        return services.topics_by_chapter(obj)


class TuitionCardDetailSerializer(serializers.ModelSerializer):
    subjects = CardSubjectSerializer(many=True, read_only=True)

    class Meta:
        model = TuitionCard
        fields = [
            'id',
            'number',
            'status',
            'parent_name',
            'parent_phone',
            'parent_email',
            'parent_relationship',
            'student_name',
            'year_group',
            'school',
            'exam_series',
            'days',
            'time_from',
            'time_to',
            'place',
            'notes',
            'subjects',
            'submitted_at',
        ]
        read_only_fields = fields
