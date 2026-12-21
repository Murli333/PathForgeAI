"""
Domain errors raised by services.

Services stay independent of FastAPI: they raise these errors and main.py
turns them into HTTP responses with the right status code. That way the same
service can be called from a router, a test, a script or an agent.
"""


class PathForgeError(Exception):
    status_code = 500

    def __init__(self, message: str):
        super().__init__(message)
        self.message = message


class InvalidInputError(PathForgeError):
    status_code = 400


class NotFoundError(PathForgeError):
    status_code = 404


class UnsupportedFileError(PathForgeError):
    status_code = 415


class FileTooLargeError(PathForgeError):
    status_code = 413


class PermissionDeniedError(PathForgeError):
    """The user has not granted the permission a tool needs."""

    status_code = 403


class ConflictError(PathForgeError):
    """The request conflicts with existing state (e.g. a duplicate application)."""

    status_code = 409


class DatasetError(PathForgeError):
    """A required data artefact is missing or has the wrong schema."""

    status_code = 500


class ServiceUnavailableError(PathForgeError):
    """An optional external dependency (LLM, embedding model) is unavailable."""

    status_code = 503
