from pydantic import ValidationError
from pydantic_core import InitErrorDetails, PydanticCustomError


def field_error(model_name: str, field: str, message: str, value: object = None) -> ValidationError:
    """A validation error of a model-level rule, located at one of its fields.

    A ``ValueError`` raised from a ``model_validator`` is reported at the model
    itself (``loc == ["body"]``), so the client cannot tell which field to mark.
    Raising this instead reports it at ``["body", field]``, the same as a field
    validator would, with ``message`` as the (Spanish) ``msg``.
    """
    return ValidationError.from_exception_data(
        model_name,
        [
            InitErrorDetails(
                type=PydanticCustomError("value_error", message),
                loc=(field,),
                input=value,
            )
        ],
    )
