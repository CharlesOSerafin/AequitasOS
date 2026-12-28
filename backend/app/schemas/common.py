from typing import Annotated

from fastapi import Path # type: ignore

# An id that fits the database's integer column. Larger numbers get a 422
# instead of a database error.
RowId = Annotated[int, Path(ge=1, le=2**31 - 1)]
