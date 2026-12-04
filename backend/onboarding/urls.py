from django.urls import path

from . import views

urlpatterns = [
    path('public/checklist/catalog/', views.ChecklistCatalogView.as_view(), name='checklist-catalog'),
    path('public/checklist/', views.ChecklistSubmitView.as_view(), name='checklist-submit'),
    path('tuition-cards/', views.TuitionCardListView.as_view(), name='tuition-card-list'),
    path('tuition-cards/<int:pk>/', views.TuitionCardDetailView.as_view(), name='tuition-card-detail'),
]
