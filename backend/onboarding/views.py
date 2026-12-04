"""The public topic checklist (no login) and the staff tuition card
views. Thin: parse, check, call onboarding.services, serialize."""

import logging

from django.db.models import Count, Prefetch
from drf_spectacular.utils import OpenApiParameter, extend_schema
from rest_framework import status
from rest_framework.exceptions import NotFound, Throttled, ValidationError
from rest_framework.response import Response
from rest_framework.views import APIView

from academics.models import Topic
from accounts.permissions import IsStaffLevel

from . import services
from .models import CardStatus, CardSubject, TuitionCard
from .permissions import PublicGetOnly, PublicPostOnly
from .serializers import ChecklistSubmitSerializer, TuitionCardDetailSerializer, TuitionCardListSerializer
from .throttles import ChecklistSubmitThrottle, ip_hash

logger = logging.getLogger('onboarding.checklist')

MAX_BODY_BYTES = 20 * 1024
RECEIVED = {'status': 'received'}


class PayloadTooLarge(ValidationError):
    status_code = status.HTTP_413_REQUEST_ENTITY_TOO_LARGE
    default_detail = 'This checklist is too large to send.'


class ChecklistCatalogView(APIView):
    """GET /public/checklist/catalog/ - the years, levels, subjects and
    topics the checklist offers, and a fresh `form_token`."""

    authentication_classes = []
    permission_classes = [PublicGetOnly]

    @extend_schema(responses={200: dict})
    def get(self, request):
        response = Response({**services.catalog(), 'form_token': services.form_token()})
        # The token must be fresh on every page open.
        response['Cache-Control'] = 'no-store'
        return response


class ChecklistSubmitView(APIView):
    """POST /public/checklist/ - a parent's topic checklist. Always 201
    {"status": "received"} once valid (bots included, who are not saved),
    400 with field errors otherwise, 429 after 5 accepted an hour from one
    IP, 413 over 20 KB."""

    authentication_classes = []
    permission_classes = [PublicPostOnly]

    @extend_schema(request=ChecklistSubmitSerializer, responses={201: dict})
    def post(self, request):
        length = request.META.get('CONTENT_LENGTH') or '0'
        if (length.isdigit() and int(length) > MAX_BODY_BYTES) or len(request.body) > MAX_BODY_BYTES:
            raise PayloadTooLarge()
        if not isinstance(request.data, dict):
            raise ValidationError({'detail': ['Send the checklist as a JSON object.']})

        body = ChecklistSubmitSerializer(data=request.data)
        body.is_valid(raise_exception=True)
        data = dict(body.validated_data)

        throttle = ChecklistSubmitThrottle()
        if not throttle.allow_request(request, self):
            raise Throttled(wait=throttle.wait())

        source = ip_hash(throttle.get_ident(request))
        reason = services.bot_reason(data.pop('website'), data.pop('started_at'))
        subjects = data.pop('subjects')
        if reason:
            logger.warning('Checklist dropped as automated (%s), ip hash %s', reason, source[:12])
            return Response(RECEIVED, status=status.HTTP_201_CREATED)
        services.submit_checklist(data, subjects, source)
        return Response(RECEIVED, status=status.HTTP_201_CREATED)


# -- staff ---------------------------------------------------------------------


class TuitionCardListView(APIView):
    """GET /tuition-cards/?status=NEW - staff only, newest first,
    unpaginated."""

    permission_classes = [IsStaffLevel]

    @extend_schema(
        parameters=[OpenApiParameter('status', str, description='NEW, APPROVED or REJECTED.')],
        responses=TuitionCardListSerializer(many=True),
    )
    def get(self, request):
        qs = TuitionCard.objects.annotate(subjects_count=Count('subjects'))
        wanted = request.query_params.get('status')
        if wanted:
            if wanted not in CardStatus.values:
                raise ValidationError({'status': [f'Must be one of: {", ".join(CardStatus.values)}.']})
            qs = qs.filter(status=wanted)
        return Response(TuitionCardListSerializer(qs, many=True).data)


class TuitionCardDetailView(APIView):
    """GET /tuition-cards/{id}/ - everything on one card. Staff only."""

    permission_classes = [IsStaffLevel]

    @extend_schema(responses=TuitionCardDetailSerializer)
    def get(self, request, pk):
        card = (
            TuitionCard.objects.prefetch_related(
                Prefetch(
                    'subjects',
                    queryset=CardSubject.objects.select_related('subject__level').prefetch_related(
                        'topics', Prefetch('subject__topics', queryset=Topic.objects.only('id', 'chapter', 'extended_only'))
                    ),
                )
            )
            .filter(pk=pk)
            .first()
        )
        if card is None:
            raise NotFound()
        return Response(TuitionCardDetailSerializer(card).data)
