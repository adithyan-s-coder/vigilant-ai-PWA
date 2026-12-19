from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from database import get_db
import models
from schemas import ThresholdUpdate, CostModelUpdate, UserProfileUpdate
from auth_utils import get_current_user
from analysis_pipeline import run_full_analysis

router = APIRouter(prefix="/api/settings", tags=["settings"])


def _get_asset(db: Session, machine_id: str) -> models.Asset:
    asset = db.query(models.Asset).filter(models.Asset.machine_id == machine_id).first()
    if not asset:
        raise HTTPException(status_code=404, detail="Asset not found")
    return asset


@router.get("/thresholds/{machine_id}")
def get_thresholds(machine_id: str, db: Session = Depends(get_db), user=Depends(get_current_user)):
    asset = _get_asset(db, machine_id)
    t = asset.thresholds
    if not t:
        t = models.AssetThreshold(asset_id=asset.id)
        db.add(t)
        db.commit()
        db.refresh(t)
    return {
        "machine_id": asset.machine_id,
        "temperature_limit": t.temperature_limit,
        "vibration_limit": t.vibration_limit,
        "current_limit": t.current_limit,
        "load_limit": t.load_limit,
        "critical_health_threshold": t.critical_health_threshold,
    }


@router.patch("/thresholds/{machine_id}")
@router.put("/thresholds/{machine_id}")
def update_thresholds(
    machine_id: str,
    payload: ThresholdUpdate,
    db: Session = Depends(get_db),
    user=Depends(get_current_user),
):
    asset = _get_asset(db, machine_id)
    t = asset.thresholds
    if not t:
        t = models.AssetThreshold(asset_id=asset.id)
        db.add(t)
    for field, value in payload.model_dump(exclude_unset=True).items():
        if value is not None:
            setattr(t, field, value)
    db.commit()
    db.refresh(t)
    # Re-run analysis if machine has sensor readings so new limits take effect
    if asset.readings:
        run_full_analysis(db, asset, persist=True)
    return {
        "machine_id": asset.machine_id,
        "temperature_limit": t.temperature_limit,
        "vibration_limit": t.vibration_limit,
        "current_limit": t.current_limit,
        "load_limit": t.load_limit,
        "critical_health_threshold": t.critical_health_threshold,
    }


@router.get("/costs/{machine_id}")
def get_costs(machine_id: str, db: Session = Depends(get_db), user=Depends(get_current_user)):
    asset = _get_asset(db, machine_id)
    c = db.query(models.CostModel).filter(models.CostModel.asset_id == asset.id).first()
    if not c:
        c = models.CostModel(asset_id=asset.id)
        db.add(c)
        db.commit()
        db.refresh(c)
    return {
        "machine_id": asset.machine_id,
        "hourly_downtime_cost": c.hourly_downtime_cost,
        "emergency_repair_cost": c.emergency_repair_cost,
        "production_loss_per_incident": c.production_loss_per_incident,
        "routine_maintenance_cost": c.routine_maintenance_cost,
        "delayed_maintenance_cost": c.delayed_maintenance_cost,
    }


@router.patch("/costs/{machine_id}")
@router.put("/costs/{machine_id}")
def update_costs(
    machine_id: str,
    payload: CostModelUpdate,
    db: Session = Depends(get_db),
    user=Depends(get_current_user),
):
    asset = _get_asset(db, machine_id)
    c = db.query(models.CostModel).filter(models.CostModel.asset_id == asset.id).first()
    if not c:
        c = models.CostModel(asset_id=asset.id)
        db.add(c)
    for field, value in payload.model_dump(exclude_unset=True).items():
        if value is not None:
            setattr(c, field, value)
    db.commit()
    db.refresh(c)
    return {
        "machine_id": asset.machine_id,
        "hourly_downtime_cost": c.hourly_downtime_cost,
        "emergency_repair_cost": c.emergency_repair_cost,
        "production_loss_per_incident": c.production_loss_per_incident,
        "routine_maintenance_cost": c.routine_maintenance_cost,
        "delayed_maintenance_cost": c.delayed_maintenance_cost,
    }


@router.get("/user")
def get_user_profile(user: models.User = Depends(get_current_user)):
    return {"name": user.name, "email": user.email}


@router.patch("/user")
@router.put("/user")
def update_user_profile(
    payload: UserProfileUpdate,
    db: Session = Depends(get_db),
    user: models.User = Depends(get_current_user),
):
    name = payload.name.strip()
    if not name:
        raise HTTPException(status_code=400, detail="Name cannot be empty")
    user.name = name
    db.add(user)
    db.commit()
    return {"name": user.name, "email": user.email}


@router.delete("/user")
def delete_user_account(
    db: Session = Depends(get_db),
    user: models.User = Depends(get_current_user),
):
    db.delete(user)
    db.commit()
    return {"status": "deleted"}
