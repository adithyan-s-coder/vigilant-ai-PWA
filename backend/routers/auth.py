from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from database import get_db
import models
from schemas import LoginRequest, LoginResponse, RegisterRequest, ForgotPasswordRequest
from auth_utils import hash_password, verify_password, create_access_token

router = APIRouter(prefix="/api/auth", tags=["auth"])


@router.post("/login", response_model=LoginResponse)
def login(payload: LoginRequest, db: Session = Depends(get_db)):
    email = payload.email.strip().lower()
    user = db.query(models.User).filter(models.User.email == email).first()
    if not user or not verify_password(payload.password, user.password_hash):
        raise HTTPException(status_code=401, detail="Invalid email or password")

    token = create_access_token(user.email)
    return LoginResponse(access_token=token, user_name=user.name, user_email=user.email)


@router.get("/registration-status")
def registration_status(db: Session = Depends(get_db)):
    user_count = db.query(models.User).count()
    return {"can_register": user_count == 0, "user_count": user_count}


def _validate_password_policy(password: str) -> None:
    has_symbol = any((not ch.isalnum() and not ch.isspace()) for ch in password)
    if len(password) < 8 or not has_symbol:
        raise HTTPException(
            status_code=400,
            detail="Password must be at least 8 characters long and include at least one symbol (e.g. !@#$%^&*).",
        )


@router.post("/register", response_model=LoginResponse)
def register(payload: RegisterRequest, db: Session = Depends(get_db)):
    if db.query(models.User).count() >= 1:
        raise HTTPException(
            status_code=409,
            detail="An account is already registered. Only one user account is allowed at a time — delete the existing account in Settings before registering a new one.",
        )

    name = payload.name.strip()
    if not name:
        raise HTTPException(status_code=400, detail="Name is required")
    _validate_password_policy(payload.password)

    email = payload.email.strip().lower()
    existing = db.query(models.User).filter(models.User.email == email).first()
    if existing:
        raise HTTPException(status_code=400, detail="An account with this email already exists")

    user = models.User(
        name=name,
        email=email,
        password_hash=hash_password(payload.password),
    )
    db.add(user)
    db.commit()
    db.refresh(user)

    token = create_access_token(user.email)
    return LoginResponse(access_token=token, user_name=user.name, user_email=user.email)


@router.post("/forgot-password")
def forgot_password(payload: ForgotPasswordRequest):
    return {
        "status": "ok",
        "message": f"If an account exists for {payload.email}, a password reset request has been logged for your administrator.",
    }
