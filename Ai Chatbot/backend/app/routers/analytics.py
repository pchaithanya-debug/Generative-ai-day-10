"""Analytics endpoints."""

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from ..database import get_db
from ..models import User
from ..schemas import LowestSimilarity, Overview, QuestionsOverTime, TopFAQ
from ..services import analytics as analytics_service
from ..utils.dependencies import get_current_user

router = APIRouter(prefix="/api/analytics", tags=["analytics"])


@router.get("/overview", response_model=Overview)
def get_overview(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return Overview(**analytics_service.overview(db))


@router.get("/questions", response_model=QuestionsOverTime)
def get_questions(
    days: int = 14,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    days = max(1, min(days, 90))
    return QuestionsOverTime(period=analytics_service.questions_over_time(db, days))


@router.get("/answered-vs-unanswered")
def get_answered_vs_unanswered(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return analytics_service.answered_vs_unanswered(db)


@router.get("/similarity-distribution")
def get_similarity_distribution(
    user: User = Depends(get_current_user), db: Session = Depends(get_db)
):
    return analytics_service.similarity_distribution(db)


@router.get("/top-categories")
def get_top_categories(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return analytics_service.top_categories(db)


@router.get("/top-faqs", response_model=list[TopFAQ])
def get_top_faqs(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return [TopFAQ(**item) for item in analytics_service.top_asked_faqs(db)]


@router.get("/lowest-similarity", response_model=list[LowestSimilarity])
def get_lowest_similarity(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return [LowestSimilarity(**item) for item in analytics_service.lowest_similarity(db)]
