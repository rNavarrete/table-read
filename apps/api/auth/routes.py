"""Sign-in routes and `/me` (sign-in design, T12.1; data contract §4
"Account")."""

from __future__ import annotations

from fastapi import APIRouter, Depends, Query, Request, Response
from sqlalchemy.orm import Session

from auth import config
from auth.deps import current_user
from auth.email import EmailUnavailable, dev_last_link, send_sign_in_link
from auth.gate import session_cookie_header
from auth.service import (
    InvalidEmail,
    LinkExpired,
    SignedInUser,
    Throttled,
    create_login_link,
    end_session,
    normalize_email,
    peek_link,
    verify_link,
)
from errors import ApiError
from schemas import Me, SignInLinkPeek, SignInLinkRequest, SignInTokenRequest
from storage.db import get_session

auth_router = APIRouter(prefix="/api/v1/auth", tags=["auth"])
me_router = APIRouter(prefix="/api/v1", tags=["auth"])

_LINK_EXPIRED = "That link has expired — send a new one."


def _me(user: SignedInUser) -> Me:
    from llm.dependency import describe_client_mode

    return Me(
        mode=config.app_mode(),
        email=user.email,
        # T12.3 stores the writer's own key; until then nobody has one.
        has_api_key=False,
        key_hint=None,
        llm_mode=describe_client_mode(),
    )


@auth_router.post("/link", status_code=202)
def request_link(
    body: SignInLinkRequest, request: Request, session: Session = Depends(get_session)
) -> dict:
    """Always the same answer for any valid address, so it never says
    whether an account exists."""
    try:
        email = normalize_email(body.email)
    except InvalidEmail:
        raise ApiError(422, "VALIDATION", "Enter a valid email address.") from None
    requester_ip = request.client.host if request.client else None
    try:
        link = create_login_link(session, email, requester_ip)
    except Throttled:
        raise ApiError(
            429,
            "SIGN_IN_THROTTLED",
            "Too many sign-in links were requested. Try again in an hour.",
        ) from None
    try:
        send_sign_in_link(email, link)
    except EmailUnavailable:
        raise ApiError(
            503, "EMAIL_UNAVAILABLE", "We couldn't send the email. Try again shortly."
        ) from None
    return {}


@auth_router.post("/peek", response_model=SignInLinkPeek)
def peek(body: SignInTokenRequest, session: Session = Depends(get_session)) -> SignInLinkPeek:
    try:
        return SignInLinkPeek(email=peek_link(session, body.token))
    except LinkExpired:
        raise ApiError(400, "SIGN_IN_LINK_EXPIRED", _LINK_EXPIRED) from None


@auth_router.post("/verify", response_model=Me)
def verify(
    body: SignInTokenRequest, response: Response, session: Session = Depends(get_session)
) -> Me:
    try:
        new_session = verify_link(session, body.token)
    except LinkExpired:
        raise ApiError(400, "SIGN_IN_LINK_EXPIRED", _LINK_EXPIRED) from None
    response.headers.append("set-cookie", session_cookie_header(new_session.token))
    return _me(new_session.user)


@auth_router.post("/signout", status_code=204)
def signout(request: Request, session: Session = Depends(get_session)) -> Response:
    end_session(session, request.cookies.get(config.SESSION_COOKIE))
    response = Response(status_code=204)
    response.headers.append("set-cookie", session_cookie_header(None))
    return response


@auth_router.get("/dev-last-link")
def dev_link(email: str = Query(...)) -> dict:
    """The last link "sent" to an address. Local mode and the hosted e2e
    (`TABLEREAD_DEV_AUTH=1`) only; 404 otherwise."""
    if not config.dev_auth_enabled():
        raise ApiError(404, "NOT_FOUND", "not found")
    try:
        link = dev_last_link(normalize_email(email))
    except InvalidEmail:
        link = None
    if link is None:
        raise ApiError(404, "NOT_FOUND", "no link has been sent to that address")
    return {"link": link}


@me_router.get("/me", response_model=Me)
def me(user: SignedInUser = Depends(current_user)) -> Me:
    return _me(user)
