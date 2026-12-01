package com.MisMascotas.backend.Integration;

import static org.assertj.core.api.Assertions.*;
import java.net.InetSocketAddress;
import java.net.SocketTimeoutException;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.web.client.RestClient;
import com.MisMascotas.backend.Exception.MercadoPagoException;
import com.sun.net.httpserver.HttpServer;

class MercadoPagoTimeoutTests {
    @Test void unaRespuestaLentaAgotaElTiempoDeLecturaReal() throws Exception {
        var recibida=new java.util.concurrent.CountDownLatch(1);
        var servidor=HttpServer.create(new InetSocketAddress("127.0.0.1",0),0);
        try(var hilos=Executors.newVirtualThreadPerTaskExecutor()) {
            servidor.setExecutor(hilos);
            servidor.createContext("/preapproval/lento", intercambio -> {
                recibida.countDown();
                try { Thread.sleep(500); }
                catch(InterruptedException ex) { Thread.currentThread().interrupt(); }
                finally { intercambio.close(); }
            });
            servidor.start();
            try {
                var cliente=new MercadoPagoClient(RestClient.builder(),"http://127.0.0.1:"+servidor.getAddress().getPort(),
                        "credencial-ficticia","https://retorno.test",1000,50);
                assertThatThrownBy(() -> cliente.consultarPreapproval("lento"))
                        .isInstanceOf(MercadoPagoException.class).hasRootCauseInstanceOf(SocketTimeoutException.class);
                assertThat(recibida.await(2,java.util.concurrent.TimeUnit.SECONDS)).isTrue();
            } finally { servidor.stop(0); }
        }
    }
    @ParameterizedTest @ValueSource(ints={0,-1})
    void noSePermitenEsperasInfinitasPorUnaConfiguracionInvalida(int invalido) {
        assertThatThrownBy(() -> new MercadoPagoClient(RestClient.builder(),"http://127.0.0.1", "ficticio", "https://retorno.test",invalido,1000))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> new MercadoPagoClient(RestClient.builder(),"http://127.0.0.1", "ficticio", "https://retorno.test",1000,invalido))
                .isInstanceOf(IllegalArgumentException.class);
    }
}
