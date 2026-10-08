from sqlalchemy.ext.asyncio import AsyncSession

from app.models.treatment import Treatment
from app.models.user import User
from app.schemas.treatment import TreatmentCreate
from app.services.medication_service import get_owned_medication


async def create_treatment(db: AsyncSession, user: User, data: TreatmentCreate) -> Treatment:
    await get_owned_medication(db, user, data.medication_id)
    treatment = Treatment(user_id=user.id, **data.model_dump())
    db.add(treatment)
    await db.commit()
    await db.refresh(treatment)
    return treatment
