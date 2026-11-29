package com.MisMascotas.backend.Entity;

import java.time.Instant;
import java.util.UUID;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.PrePersist;
import jakarta.persistence.Table;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

@Entity
@Table(name = "codigo_verificacion")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class CodigoVerificacion {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    @Column(name = "id_codigo", updatable = false, nullable = false)
    private UUID idCodigo;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "usuario_id", nullable = false)
    private Usuario usuario;

    @NotBlank
    @Column(name = "codigo", nullable = false, length = 10)
    private String codigo;

    @Column(name = "creado_en", nullable = false, updatable = false)
    private Instant creadoEn;

    @Column(name = "expira_en", nullable = false)
    @NotNull
    private Instant expiraEn;

    @Column(name = "usado", nullable = false)
    @Builder.Default
    private Boolean usado = false;

    // Incluye el intento correcto y las reservas cuya creación de sesión termina en rollback.
    @Column(name = "intentos_verificacion", nullable = false)
    private int intentosVerificacion;

    @Column(name = "verificado_en")
    private Instant verificadoEn;

    // Desempata emisiones con la misma fecha sin depender del orden aleatorio de los UUID.
    @Column(name = "orden_emision", insertable = false, updatable = false, nullable = false)
    private Long ordenEmision;

    @PrePersist
    protected void onCreate() {
        if (creadoEn == null) {
            creadoEn = Instant.now();
        }
    }
}
