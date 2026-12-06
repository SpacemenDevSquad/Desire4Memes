from cryptography.fernet import Fernet
from pwdlib import PasswordHash
from pwdlib.hashers.argon2 import Argon2Hasher

class Hasher:
    def __init__(self, pepper_key: bytes):
        self.pepper = Fernet(pepper_key)
        self.pwd_hash = PasswordHash([Argon2Hasher()])

    def hash(self, password: str) -> bytes:
        hash: str = self.pwd_hash.hash(password)

        hash_bytes: bytes = hash.encode('utf-8')
        peppered_hash: bytes = self.pepper.encrypt(hash_bytes)
        return peppered_hash

    def check(self, password: str, peppered_hash: bytes) -> bool:
        hash_bytes: bytes = self.pepper.decrypt(peppered_hash)
        hash: str = hash_bytes.decode('utf-8')
        return self.pwd_hash.verify(password, hash)

    def check_and_update(self, password: str, peppered_hash: bytes) -> tuple[bool, bytes | None]:
        """
        Check a password, and say whether its stored hash should be replaced.

        Returns (is_valid, new_peppered_hash). new_peppered_hash is None unless the password
        is valid and the stored hash was made with older Argon2 settings than the current ones;
        the caller should then save it in place of the old one.
        """
        hash_bytes: bytes = self.pepper.decrypt(peppered_hash)
        hash: str = hash_bytes.decode('utf-8')

        is_valid, updated_hash = self.pwd_hash.verify_and_update(password, hash)

        if is_valid and updated_hash is not None:
            return True, self.pepper.encrypt(updated_hash.encode('utf-8'))
        return is_valid, None

    @staticmethod
    def random_pepper() -> bytes:
        return Fernet.generate_key()
