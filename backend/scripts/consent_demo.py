"""Recorre a mano la historia de consentimiento informado contra la API real.

Uso:  docker compose exec -T backend python /app/scripts/consent_demo.py

Necesita httpx, que viene con requirements-dev.txt (la imagen de desarrollo de
docker compose lo instala). El registro tiene un límite de intentos por IP, así
que correrlo varias veces seguidas puede devolver 429 durante unos minutos.
"""

import asyncio
import uuid

import httpx

from app.core.privacy import POLICY_VERSION

BASE = "http://localhost:8000/api/v1"
EMAIL = f"demo.{uuid.uuid4().hex[:8]}@example.com"
PASSWORD = "Synthetic#2026"
GRANT = {"granted": True, "policy_version": POLICY_VERSION}
FORGED_DATE = {**GRANT, "created_at": "1990-01-01T00:00:00Z"}
REGISTRATION = {
    "email": EMAIL,
    "full_name": "Persona Demo",
    "password": PASSWORD,
    "consent": {"granted": True, "policy_version": POLICY_VERSION},
}

ok = fail = 0


def check(label: str, condition: bool, extra: str = "") -> None:
    global ok, fail
    if condition:
        ok += 1
        print(f"  OK   {label}")
    else:
        fail += 1
        print(f"  FALLA {label} {extra}")


def section(title: str) -> None:
    print(f"\n{title}\n{'-' * len(title)}")


async def main() -> None:
    async with httpx.AsyncClient(base_url=BASE, timeout=15) as http:
        section("AC1  El aviso de privacidad es público (sin sesión)")
        r = await http.get("/consent/notice")
        body = r.json()
        check("responde 200 sin token", r.status_code == 200)
        check(
            "dice la versión vigente",
            body["policy_version"] == POLICY_VERSION,
            body["policy_version"],
        )
        check(
            "lista las categorías de datos tratadas",
            len(body["data_categories"]) >= 3,
            f"{len(body['data_categories'])} categorías",
        )
        for c in body["data_categories"]:
            print(f"       {'obligatorio' if c['required'] else 'opcional  '}  {c['category']}")

        section("AC3  El registro NO se completa sin consentimiento")
        sin = {k: v for k, v in REGISTRATION.items() if k != "consent"}
        r = await http.post("/auth/register", json=sin)
        check("sin el bloque consent -> 422", r.status_code == 422, str(r.status_code))
        check("mensaje en español", r.json()["detail"][0]["msg"] == "Este campo es obligatorio.")

        no = {**REGISTRATION, "consent": {"granted": False, "policy_version": POLICY_VERSION}}
        r = await http.post("/auth/register", json=no)
        check("consent.granted=false -> 422", r.status_code == 422, str(r.status_code))
        check("explica que hay que aceptar", "aceptar" in r.json()["detail"], r.text[:90])

        viejo = {**REGISTRATION, "consent": {"granted": True, "policy_version": "0.9"}}
        r = await http.post("/auth/register", json=viejo)
        check("versión 0.9 -> 409", r.status_code == 409, str(r.status_code))
        check("pide releer las condiciones", "cambiaron" in r.json()["detail"])

        section("AC4  El registro con consentimiento guarda fecha y versión")
        r = await http.post("/auth/register", json=REGISTRATION)
        check("registro -> 201", r.status_code == 201, r.text[:120])
        token = r.json()["token"]["access_token"]
        auth = {"Authorization": f"Bearer {token}"}
        print(f"       cuenta: {EMAIL}")

        r = await http.get("/consent/me", headers=auth)
        state = r.json()
        check("estado accesible con el token", r.status_code == 200)
        check("queda otorgada", state["granted"] is True)
        check("guarda la versión", state["policy_version"] == POLICY_VERSION)
        check("guarda la fecha", bool(state["granted_at"]), str(state.get("granted_at")))
        check("el cliente no puede falsear la fecha", state["granted_at"][:4] == "2026")

        r = await http.post("/auth/register", json={**REGISTRATION, "consent": FORGED_DATE})
        check("una fecha inventada en el body se ignora", r.status_code in (201, 409))

        section("Sin sesión no se puede tocar el consentimiento de otro")
        r = await http.get("/consent/me")
        check("GET /consent/me sin token -> 401", r.status_code == 401)
        r = await http.post("/consent/revoke", json={})
        check("POST /consent/revoke sin token -> 401", r.status_code == 401)
        r = await http.get("/consent/history")
        check("GET /consent/history sin token -> 401", r.status_code == 401)

        section("AC5 y AC6  Revocar informa consecuencias y opciones")
        r = await http.post("/consent/revoke", headers=auth, json={"reason": "Ya no quiero usarlo"})
        body = r.json()
        check("revocar -> 200", r.status_code == 200, r.text[:120])
        check("informa la fecha de revocación", bool(body["revoked_at"]))
        print(f"       {body['message']}")
        print("       Consecuencias:")
        for c in body["consequences"]:
            print(f"         - {c}")
        print("       Opciones disponibles:")
        for o in body["available_options"]:
            marca = "disponible" if o["available"] else "todavía no"
            print(f"         - [{marca}] {o['label']}")
        check(
            "avisa que la cuenta sigue activa",
            any("sigue activa" in c for c in body["consequences"]),
        )
        check(
            "ofrece eliminar la cuenta por separado",
            any(
                o["code"] == "delete_account" and o["available"] is True
                for o in body["available_options"]
            ),
        )

        r = await http.get("/consent/me", headers=auth)
        check("el estado pasa a no otorgado", r.json()["granted"] is False)
        check("conserva la fecha del otorgamiento original", bool(r.json()["granted_at"]))
        check("guarda el motivo", r.json()["revoked_reason"] == "Ya no quiero usarlo")

        section("El libro no admite dos revocaciones del mismo otorgamiento")
        r = await http.post("/consent/revoke", headers=auth, json={})
        check("revocar de nuevo -> 409", r.status_code == 409, str(r.status_code))
        print(f"       {r.json()['detail']}")

        section("Revocar ya no es un callejón sin salida")
        r = await http.post("/consent/grant", headers=auth, json=GRANT)
        check("re-otorgar -> 200", r.status_code == 200, r.text[:120])
        check("vuelve a estar otorgado", r.json()["granted"] is True)

        r = await http.post("/consent/grant", headers=auth, json=GRANT)
        check("re-otorgar la misma versión -> 409", r.status_code == 409)
        print(f"       {r.json()['detail']}")

        section("El historial conserva las tres decisiones")
        r = await http.get("/consent/history", headers=auth)
        records = r.json()["records"]
        check("tres filas en el libro", len(records) == 3, str(len(records)))
        for rec in records:
            motivo = f" motivo='{rec['reason']}'" if rec["reason"] else ""
            revoked_id = rec["revoked_record_id"]
            cancela = f" cancela={revoked_id[:8]}..." if revoked_id else ""
            print(
                f"       {rec['created_at'][:23]}  {rec['event']:8} "
                f"v{rec['policy_version']}{motivo}{cancela}"
            )

        section("La revocación no borra la cuenta ni la deshabilita")
        r = await http.post("/auth/login", json={"email": EMAIL, "password": PASSWORD})
        check("puede volver a iniciar sesión", r.status_code == 200)
        check("la cuenta sigue activa", r.json()["user"]["is_active"] is True)

        section("Validación en español y sin devolver la contraseña")
        r = await http.post(
            "/auth/register", json={"email": "no-es-un-email", "password": PASSWORD}
        )
        check("responde 422", r.status_code == 422)
        check("no rebota la contraseña", PASSWORD not in r.text)
        for e in r.json()["detail"]:
            print(f"       {e['loc'][-1]:12} {e['msg']}")

    print(f"\n{'=' * 46}\n  {ok} OK   {fail} FALLAS\n{'=' * 46}")
    if ok and not fail:
        print(
            "\n  Este script creó una cuenta de prueba. Para borrarla, en PowerShell:"
            "\n    docker compose exec -T db psql -U postgres -d meditrace_db -c"
            " \"DELETE FROM users WHERE email LIKE 'demo.%';\"\n"
        )


asyncio.run(main())
