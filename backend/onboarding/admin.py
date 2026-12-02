from django.contrib import admin

from .models import CardSubject, TuitionCard


class CardSubjectInline(admin.TabularInline):
    model = CardSubject
    extra = 0
    autocomplete_fields = []
    raw_id_fields = ['topics']


@admin.register(TuitionCard)
class TuitionCardAdmin(admin.ModelAdmin):
    list_display = ['id', 'status', 'student_name', 'year_group', 'parent_name', 'parent_phone', 'submitted_at']
    list_filter = ['status', 'year_group']
    search_fields = ['student_name', 'parent_name', 'parent_phone']
    readonly_fields = ['submitted_at', 'source_ip_hash']
    inlines = [CardSubjectInline]
