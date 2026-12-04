"""Rate limiting the public checklist by a salted hash of the IP."""

import hashlib
import hmac

from django.conf import settings
from rest_framework.throttling import SimpleRateThrottle

SUBMISSIONS_PER_HOUR = 5


def ip_hash(ip):
    """A keyed SHA-256 of the IP: stable enough to rate limit and spot
    abuse, useless for recovering the address without the secret key."""
    key = f'{settings.SECRET_KEY}:checklist-ip'.encode()
    return hmac.new(key, (ip or '').encode(), hashlib.sha256).hexdigest()


class ChecklistSubmitThrottle(SimpleRateThrottle):
    """5 accepted submissions per hour per IP hash. The view calls it only
    once a submission is valid, so a parent fixing mistakes is never
    locked out by their own 400s."""

    scope = 'checklist_submit'
    rate = f'{SUBMISSIONS_PER_HOUR}/hour'

    def get_rate(self):
        return self.rate

    def get_cache_key(self, request, view):
        return self.cache_format % {'scope': self.scope, 'ident': ip_hash(self.get_ident(request))}
