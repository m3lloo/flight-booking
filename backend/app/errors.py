"""One error type for the API, rendered as {"error": {"code", "message"}}."""
from __future__ import annotations


class ApiError(Exception):
    def __init__(
        self,
        message: str,
        status: int = 400,
        code: str = "bad_request",
        fields: dict | None = None,
    ):
        super().__init__(message)
        self.message, self.status, self.code, self.fields = message, status, code, fields or {}

    def to_response(self):
        body: dict = {"code": self.code, "message": self.message}
        if self.fields:
            body["fields"] = self.fields
        return {"error": body}, self.status
