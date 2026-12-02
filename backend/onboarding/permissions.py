from rest_framework.exceptions import MethodNotAllowed
from rest_framework.permissions import BasePermission


class PublicPostOnly(BasePermission):
    """Anyone may POST; every other method is a 405, before anything else
    is looked at. Used only by the public checklist submit."""

    def has_permission(self, request, view):
        if request.method != 'POST':
            raise MethodNotAllowed(request.method)
        return True


class PublicGetOnly(BasePermission):
    """Anyone may GET (and HEAD); everything else is a 405."""

    def has_permission(self, request, view):
        if request.method not in ('GET', 'HEAD'):
            raise MethodNotAllowed(request.method)
        return True
