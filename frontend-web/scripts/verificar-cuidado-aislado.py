"""WEB-CUI-01: invitaciones, cupos y vínculos por HTTP real en Docker aislado.

Desde frontend-web: python -B scripts/verificar-cuidado-aislado.py
Las cuentas y los datos pertenecen exclusivamente al entorno temporal.
"""
import argparse
from datetime import datetime
import importlib.util
from pathlib import Path
import uuid

ruta = Path(__file__).with_name("verificar-mascotas-aislado.py")
especificacion = importlib.util.spec_from_file_location("entorno_cuidado_aislado", ruta)
entorno = importlib.util.module_from_spec(especificacion)
especificacion.loader.exec_module(entorno)


def verificar_cuidado(http, alta, aprobar, cuentas, fijar_fase):
    base = "/cuidado-compartido"
    mascota = alta("free", "Luna invitaciones QA")
    alta("premium", "Luna Premium QA")

    def consultar(actor="free"):
        return http(actor, base + "/me")

    def invitar(destino, perfil="Familia", actor="free"):
        invitacion = http(actor, base + "/invitaciones", "POST", {"emailInvitado": cuentas[destino]["email"], "perfil": perfil}, 201)
        uuid.UUID(invitacion["idInvitacion"])
        assert invitacion["estado"] == "PENDIENTE" and invitacion["perfil"] == perfil
        assert datetime.fromisoformat(invitacion["expiraEn"]) > datetime.fromisoformat(invitacion["creadoEn"])
        return invitacion

    fijar_fase("C01")
    familiar = invitar("familia")
    cuidador = invitar("cuidador", "Cuidador")
    for actor, invitacion in [("familia", familiar), ("cuidador", cuidador)]:
        assert any(i["idInvitacion"] == invitacion["idInvitacion"] for i in consultar(actor)["invitacionesRecibidas"])
        assert all(m["idMascota"] != mascota["idMascota"] for m in http(actor, "/mascotas"))
        assert http(actor, "/mascotas/" + mascota["idMascota"], esperado=403)["codigo"] == "ACCESO_DENEGADO"
    cupo = consultar()["cupo"]
    assert cupo["ocupados"] == 2 and cupo["disponibles"] == 1 and cupo["invitacionesPendientes"] == 2
    aprobar("C01")

    fijar_fase("C02")
    aceptada = http("familia", base + "/invitaciones/" + familiar["idInvitacion"] + "/aceptar", "POST")
    assert aceptada["acceso"]["perfil"] == "Familia" and aceptada["acceso"]["activo"]
    assert any(m["idMascota"] == mascota["idMascota"] for m in http("familia", "/mascotas"))
    cupo = consultar()["cupo"]
    assert cupo["accesosActivos"] == 1 and cupo["invitacionesPendientes"] == 1 and cupo["ocupados"] == 2
    invitar("premium")
    antes = consultar()
    assert antes["cupo"]["ocupados"] == 3 and antes["cupo"]["disponibles"] == 0
    error = http("free", base + "/invitaciones", "POST", {"emailInvitado": cuentas["extra"]["email"], "perfil": "Cuidador"}, 409)
    assert error["codigo"] == "LIMITE_INVITADOS_ALCANZADO" and error["mensaje"]
    assert consultar() == antes
    aprobar("C02")

    fijar_fase("C03")
    antes = consultar()
    error = http("free", base + "/invitaciones", "POST", {"emailInvitado": "inexistente-" + uuid.uuid4().hex + "@example.test", "perfil": "Familia"}, 404)
    assert error["codigo"] == "RECURSO_NO_ENCONTRADO" and error["mensaje"]
    assert consultar() == antes
    aprobar("C03")

    fijar_fase("C04")
    rechazada = http("cuidador", base + "/invitaciones/" + cuidador["idInvitacion"] + "/rechazar", "POST")
    assert rechazada["estado"] == "RECHAZADA"
    assert consultar()["cupo"]["disponibles"] == 1
    nueva = invitar("cuidador", "Cuidador")
    cancelada = http("free", base + "/invitaciones/" + nueva["idInvitacion"] + "/cancelar", "POST")
    assert cancelada["estado"] == "CANCELADA" and consultar()["cupo"]["disponibles"] == 1
    aprobar("C04")

    fijar_fase("C05")
    acceso = aceptada["acceso"]
    revocado = http("free", base + "/accesos/" + acceso["idAcceso"], "DELETE")
    assert not revocado["activo"]
    assert consultar()["cupo"]["disponibles"] == 2
    assert consultar("familia")["cuidadosRecibidos"] == []
    assert all(m["idMascota"] != mascota["idMascota"] for m in http("familia", "/mascotas"))
    assert http("familia", "/mascotas/" + mascota["idMascota"], esperado=403)["codigo"] == "ACCESO_DENEGADO"
    aprobar("C05")

    fijar_fase("C06")
    nueva = invitar("cuidador", "Cuidador")
    aceptada = http("cuidador", base + "/invitaciones/" + nueva["idInvitacion"] + "/aceptar", "POST")
    assert aceptada["acceso"]["perfil"] == "Cuidador"
    assert http("cuidador", "/mascotas/" + mascota["idMascota"])["idMascota"] == mascota["idMascota"]
    salida = http("cuidador", base + "/accesos/" + aceptada["acceso"]["idAcceso"] + "/salir", "POST")
    assert not salida["activo"]
    assert consultar("cuidador")["cuidadosRecibidos"] == []
    assert http("cuidador", "/mascotas/" + mascota["idMascota"], esperado=403)["codigo"] == "ACCESO_DENEGADO"
    aprobar("C06")

    fijar_fase("C07")
    for destino in ["free", "familia", "cuidador", "extra"]:
        invitar(destino, actor="premium")
    cupo = consultar("premium")["cupo"]
    assert cupo["esPremium"] is True and cupo["limite"] is None and cupo["disponibles"] is None
    assert cupo["ocupados"] == 4
    aprobar("C07")

    fijar_fase("C08")
    antes = consultar()
    for pedido, codigo in [
        ({"emailInvitado": cuentas["free"]["email"], "perfil": "Familia"}, "AUTO_INVITACION"),
        ({"emailInvitado": cuentas["premium"]["email"], "perfil": "Familia"}, "INVITACION_YA_PENDIENTE"),
    ]:
        assert http("free", base + "/invitaciones", "POST", pedido, 409)["codigo"] == codigo
    assert consultar() == antes
    aprobar("C08")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--imagen-backend", default="mismascotas-backend:local-" + entorno.REFERENCIA)
    parser.add_argument("--imagen-db", default="mismascotas-db-qa:local-" + entorno.REFERENCIA)
    parser.add_argument("--salida", default=".vitest/cuidado-aislado")
    opciones = parser.parse_args()
    opciones.ticket = "WEB-CUI-01"
    opciones.cuentas_extra = ["extra"]
    informe = entorno.verificar(opciones, verificar_cuidado)
    print(f"WEB-CUI-01: {len(informe['casos'])}/8 casos HTTP reales aprobados", flush=True)
