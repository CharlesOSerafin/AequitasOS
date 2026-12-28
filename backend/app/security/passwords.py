from argon2 import PasswordHasher # type: ignore
from argon2.exceptions import InvalidHashError, VerificationError # type: ignore

_hasher = PasswordHasher()

# A real argon2 hash of a random string. Login checks against it when the
# email doesn't exist, so a wrong email takes as long as a wrong password
# and response times don't reveal which emails have accounts.
_DUMMY_HASH = _hasher.hash("not-a-real-password-placeholder")

def hash_password(password: str) -> str:
    return _hasher.hash(password)

def verify_password(plain_password: str, hashed_password: str) -> bool:
    try:
        return _hasher.verify(hashed_password, plain_password)
    except (VerificationError, InvalidHashError):
        return False

def burn_verify_time(plain_password: str) -> None:
    verify_password(plain_password, _DUMMY_HASH)
