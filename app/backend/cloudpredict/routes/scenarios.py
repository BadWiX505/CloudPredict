from __future__ import annotations

from fastapi import APIRouter

from ..schemas.common import error_responses
from ..schemas.scenarios import ScenarioGenerateRequest, ScenarioGenerateResponse
from ..simulation.scenarios import draw_seed, generate_scenario

router = APIRouter(prefix="/scenarios", tags=["scénarios"])


@router.post(
    "/generate",
    response_model=ScenarioGenerateResponse,
    summary="Générer les métriques d'un scénario de charge",
    description="Renvoie des métriques courantes et les mesures CPU à t−15, t−10, t−5 min (simulées). Même graine → même résultat.",
    responses=error_responses(422),
)
def generate(body: ScenarioGenerateRequest) -> ScenarioGenerateResponse:
    seed = body.seed if body.seed is not None else draw_seed()
    return ScenarioGenerateResponse(**generate_scenario(body.scenario, seed))
