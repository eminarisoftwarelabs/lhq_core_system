"""Year 5 uses the Primary (Year 6) subjects and topics, so the Primary
level covers Year 5 as well (Feature 3, topic checklist)."""

from django.db import migrations

PRIMARY = 'Primary (Year 6)'


def add_year_5(apps, schema_editor):
    Level = apps.get_model('academics', 'Level')
    for level in Level.objects.filter(name=PRIMARY):
        if 5 not in level.year_groups:
            level.year_groups = sorted([5, *level.year_groups])
            level.save(update_fields=['year_groups'])


def remove_year_5(apps, schema_editor):
    Level = apps.get_model('academics', 'Level')
    for level in Level.objects.filter(name=PRIMARY):
        level.year_groups = [y for y in level.year_groups if y != 5]
        level.save(update_fields=['year_groups'])


class Migration(migrations.Migration):
    dependencies = [
        ('academics', '0010_session_change_request_approval_note'),
    ]

    operations = [migrations.RunPython(add_year_5, remove_year_5)]
