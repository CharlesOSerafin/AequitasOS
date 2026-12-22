from passlib.context import CryptContext # type: ignore

pwd_context = CryptContext(schemes=["argon2"], deprecated="auto")

# A real argon2 hash of a random string. Login checks against it when the
# email doesn't exist, so a wrong email takes as long as a wrong password
# and response times don't reveal which emails have accounts.
_DUMMY_HASH = pwd_context.hash("not-a-real-password-placeholder")

def hash_password(password: str) -> str:
    return pwd_context.hash(password)

def verify_password(plain_password: str, hashed_password: str) -> bool:
    return pwd_context.verify(plain_password, hashed_password)

def burn_verify_time(plain_password: str) -> None:
    pwd_context.verify(plain_password, _DUMMY_HASH)
