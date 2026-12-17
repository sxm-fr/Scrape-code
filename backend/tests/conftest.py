import pytest

from app.main import app


@pytest.fixture(autouse=True)
def reset_rate_limiter():
    app.state.limiter.reset()
    yield
    app.state.limiter.reset()
