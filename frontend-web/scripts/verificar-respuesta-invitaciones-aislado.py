"""WEB-CUI-02: detalle, transiciones e identidad en Docker exclusivo.

python -B scripts/verificar-respuesta-invitaciones-aislado.py
La única preparación SQL envejece una invitación de la base temporal, sin tocar QA habitual.
"""
import argparse
import importlib.util
from pathlib import Path
import secrets
import uuid

ruta = Path(__file__).with_name("verificar-mascotas-aislado.py")
especificacion = importlib.util.spec_from_file_location("entorno_respuestas_aislado", ruta)
entorno = importlib.util.module_from_spec(especificacion)
especificacion.loader.exec_module(entorno)


def verificar_respuestas(http, alta, aprobar, cuentas, fijar_fase, sql):
    base = "/cuidado-compartido"
    mascota = alta("free", "Luna enlaces QA")

    def invitar(actor, perfil="Familia"):
        return http("free", base + "/invitaciones", "POST", {"emailInvitado": cuentas[actor]["email"], "perfil": perfil}, 201)

    def ruta_invitacion(invitacion):
        return base + "/invitaciones/" + invitacion["idInvitacion"]

    fijar_fase("E01")
    familiar = invitar("familia")
    cuidador = invitar("cuidador", "Cuidador")
    for actor, invitacion in [("familia", familiar), ("cuidador", cuidador)]:
        detalle = http(actor, ruta_invitacion(invitacion))
        assert detalle["estado"] == "PENDIENTE" and detalle["perfil"] == invitacion["perfil"]
        assert http("free", ruta_invitacion(invitacion))["estado"] == "PENDIENTE"
        assert http(actor, base + "/me")["cuidadosRecibidos"] == []
        assert all(m["idMascota"] != mascota["idMascota"] for m in http(actor, "/mascotas"))
    assert http("premium", ruta_invitacion(familiar), esperado=403)["codigo"] == "ACCESO_DENEGADO"
    assert http("familia", base + "/invitaciones/" + str(uuid.uuid4()), esperado=404)["codigo"] == "RECURSO_NO_ENCONTRADO"
    aprobar("E01")

    fijar_fase("E02")
    aceptada = http("familia", ruta_invitacion(familiar) + "/aceptar", "POST")
    acceso = aceptada["acceso"]
    assert aceptada["invitacion"]["estado"] == "ACEPTADA" and acceso["activo"] and acceso["perfil"] == "Familia"
    assert acceso["idAcceso"] != familiar["idInvitacion"]
    repetida = http("familia", ruta_invitacion(familiar) + "/aceptar", "POST")
    assert repetida["acceso"]["idAcceso"] == acceso["idAcceso"]
    assert len(http("familia", base + "/me")["cuidadosRecibidos"]) == 1
    assert any(m["idMascota"] == mascota["idMascota"] for m in http("familia", "/mascotas"))
    rechazada = http("cuidador", ruta_invitacion(cuidador) + "/rechazar", "POST")
    assert rechazada["estado"] == "RECHAZADA"
    assert http("cuidador", ruta_invitacion(cuidador))["estado"] == "RECHAZADA"
    assert http("cuidador", base + "/me")["cuidadosRecibidos"] == []
    assert all(m["idMascota"] != mascota["idMascota"] for m in http("cuidador", "/mascotas"))
    aprobar("E02")

    fijar_fase("E03")
    expirada = invitar("cuidador", "Cuidador")
    identificador = str(uuid.UUID(expirada["idInvitacion"]))
    # Preparación de QA necesaria para probar vencimiento del servidor, no del navegador.
    sql(f"UPDATE invitacion SET creado_en=now()-interval '49 hours', expira_en=now()-interval '1 hour' WHERE id_invitacion='{identificador}';")
    assert http("cuidador", ruta_invitacion(expirada))["estado"] == "EXPIRADA"
    error = http("cuidador", ruta_invitacion(expirada) + "/aceptar", "POST", esperado=410)
    assert error["codigo"] == "INVITACION_EXPIRADA"
    assert http("cuidador", base + "/me")["cuidadosRecibidos"] == []
    aprobar("E03")

    fijar_fase("E04")
    cancelada = invitar("cuidador", "Cuidador")
    http("cuidador", ruta_invitacion(cancelada))
    http("free", ruta_invitacion(cancelada) + "/cancelar", "POST")
    assert http("cuidador", ruta_invitacion(cancelada))["estado"] == "CANCELADA"
    assert http("cuidador", ruta_invitacion(cancelada) + "/aceptar", "POST", esperado=409)["codigo"] == "INVITACION_NO_PENDIENTE"
    assert http("cuidador", ruta_invitacion(cuidador) + "/aceptar", "POST", esperado=409)["codigo"] == "INVITACION_NO_PENDIENTE"
    aprobar("E04")

    fijar_fase("E05")
    http("free", base + "/accesos/" + acceso["idAcceso"], "DELETE")
    assert http("familia", ruta_invitacion(familiar))["estado"] == "ACEPTADA"
    historica = http("familia", ruta_invitacion(familiar) + "/aceptar", "POST")
    assert historica["invitacion"]["estado"] == "ACEPTADA"
    assert historica["acceso"]["idAcceso"] == acceso["idAcceso"] and not historica["acceso"]["activo"]
    assert http("familia", base + "/me")["cuidadosRecibidos"] == []
    assert all(m["idMascota"] != mascota["idMascota"] for m in http("familia", "/mascotas"))
    assert http("familia", "/mascotas/" + mascota["idMascota"], esperado=403)["codigo"] == "ACCESO_DENEGADO"
    aprobar("E05")

    fijar_fase("E06")
    email = "sin-verificar-" + uuid.uuid4().hex + "@example.test"
    pre = http(None, "/auth/register", "POST", {"nombre": "Sin verificar QA", "email": email, "password": secrets.token_hex(12) + "A1"})
    cuentas["sin-verificar"] = {"token": pre["token"]}
    assert "accessToken" not in pre and "refreshToken" not in pre
    pendiente = http("free", base + "/invitaciones", "POST", {"emailInvitado": email, "perfil": "Familia"}, 201)
    assert http("sin-verificar", ruta_invitacion(pendiente), esperado=401)["codigo"] == "NO_AUTENTICADO"
    assert http("sin-verificar", ruta_invitacion(pendiente) + "/aceptar", "POST", esperado=401)["codigo"] == "NO_AUTENTICADO"
    assert http("free", ruta_invitacion(pendiente))["estado"] == "PENDIENTE"
    aprobar("E06")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--imagen-backend", default="mismascotas-backend:local-" + entorno.REFERENCIA)
    parser.add_argument("--imagen-db", default="mismascotas-db-qa:local-" + entorno.REFERENCIA)
    parser.add_argument("--salida", default=".vitest/respuesta-invitaciones-aislado")
    opciones = parser.parse_args()
    opciones.ticket = "WEB-CUI-02"
    opciones.preparacion_sql = True
    informe = entorno.verificar(opciones, verificar_respuestas)
    print(f"WEB-CUI-02: {len(informe['casos'])}/6 casos HTTP reales aprobados", flush=True)
