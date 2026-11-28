from django.core.management.base import BaseCommand

from academics.scheduling import rebalance


class Command(BaseCommand):
    help = (
        'Close student subjects whose confirmed end has passed, then rebalance every active one: '
        'a session whose log window closed (missed log) gets a replacement at the end. '
        'Idempotent: safe to run daily.'
    )

    def handle(self, *args, **options):
        closed, created = rebalance.rebalance_all()
        self.stdout.write(
            self.style.SUCCESS(f'Ended {closed} student subject(s). Added {created} session(s).')
        )
