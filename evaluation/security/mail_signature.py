"""Offline DKIM interoperability check with a throwaway key and in-memory DNS."""
import base64
from email import policy
from email.parser import BytesParser

import dkim
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric import rsa

text = b"Checkout reset 0x" + b"0"*63 + b"1"
key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
private = key.private_bytes(serialization.Encoding.PEM, serialization.PrivateFormat.TraditionalOpenSSL,
                            serialization.NoEncryption())
public = key.public_key().public_bytes(serialization.Encoding.DER,
                                       serialization.PublicFormat.SubjectPublicKeyInfo)
domain = b"example.org"
address = b"test@" + domain
message = (b"From: " + address + b"\r\nTo: " + address + b"\r\nSubject: " + text +
           b"\r\nContent-Type: text/plain\r\n\r\n" + text + b"\r\n")


def resolve(name, **kwargs):
    if name.rstrip(b".") != b"local._domainkey.example.org":
        return None
    return b"v=DKIM1; k=rsa; p=" + base64.b64encode(public)


def verify(raw, expected):
    if dkim.verify(raw, dnsfunc=resolve) != expected:
        raise ValueError("Unexpected DKIM verification result")


def sign(fields, partial=False):
    return dkim.sign(message, b"local", domain, private, include_headers=fields,
                     length=partial, signature_algorithm=b"rsa-sha256") + message


signed = [b"from", b"to", b"subject"]
full = sign(signed)
verify(full, True)
verify(full.replace(text, b"Changed", 1), False)
verify(full.replace(b"From: test@", b"From: other@"), False)
verify(full + b"additional text\r\n", False)
# These remain cryptographically valid. The application separately refuses
# absent Subject coverage and partial-body signatures in SignedHeaders.t.sol.
verify(sign([b"from", b"to"]).replace(text, b"Changed", 1), True)
verify(sign(signed, True) + b"additional text\r\n", True)
parsed = BytesParser(policy=policy.default).parsebytes(full)
if parsed["Subject"] != text.decode() or parsed.get_payload(decode=True).rstrip() != text:
    raise ValueError("MIME round trip failed")
print("6 DKIM assertions passed with a local RSA-2048 key and in-memory DNS.")
