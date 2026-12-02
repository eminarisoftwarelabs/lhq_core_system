"""
URL configuration for config project.

API-only: everything except /admin/ lives under /api/ and returns JSON.
"""
from django.contrib import admin
from django.urls import include, path
from drf_spectacular.views import (
    SpectacularAPIView,
    SpectacularRedocView,
    SpectacularSwaggerView,
)

urlpatterns = [
    path('admin/', admin.site.urls),
    path('api/schema/', SpectacularAPIView.as_view(), name='schema'),
    path(
        'api/docs/',
        SpectacularSwaggerView.as_view(url_name='schema'),
        name='swagger-ui',
    ),
    path(
        'api/redoc/',
        SpectacularRedocView.as_view(url_name='schema'),
        name='redoc',
    ),
    path('api/', include('core.urls')),
    path('api/', include('accounts.urls')),
    path('api/', include('academics.urls')),
    path('api/', include('clients.urls')),
    path('api/', include('enrollments.urls')),
    path('api/', include('enquiries.urls')),
    path('api/', include('billing.urls')),
    path('api/', include('assessments.urls')),
    path('api/', include('overview.urls')),
    path('api/', include('onboarding.urls')),
]
