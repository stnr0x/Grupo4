package ar.edu.pp1.pedidos.servicio;

import java.time.DayOfWeek;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.time.temporal.TemporalAdjusters;

// Calculos de fechas que usan varios servicios.
public final class Plazos {

    private Plazos() {
    }

    // lunes de la semana de una fecha, ej: 2026-10-28 -> 2026-10-26
    public static LocalDate lunesDe(LocalDate fecha) {
        return fecha.with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY));
    }

    // el servicio es de lunes a viernes: ultimo dia de la semana de una fecha
    public static LocalDate viernesDe(LocalDate fecha) {
        return lunesDe(fecha).plusDays(4);
    }

    // plazo para pedir o modificar: el jueves anterior a esa semana, a las 12 hs
    // (un dia antes del ultimo dia habil)
    public static LocalDateTime plazoDe(LocalDate fecha) {
        return lunesDe(fecha).minusDays(4).atTime(LocalTime.NOON);
    }

    // limite del admin para publicar o cambiar el menu: un dia antes del cierre
    // (miercoles 12 hs), asi los empleados tienen al menos 24 hs para pedir
    public static LocalDateTime limitePublicacion(LocalDate fecha) {
        return plazoDe(fecha).minusDays(1);
    }

    // lunes de la semana para la que el empleado pide: la que viene, o la
    // siguiente si el plazo de la que viene ya cerro (jueves 12 hs).
    // Ej: martes 01/12 -> 07/12 · jueves 03/12 12:00 -> 14/12.
    // (La misma regla esta en lunesSemanaQueViene() de datos.js.)
    public static LocalDate lunesSemanaQueViene(LocalDateTime ahora) {
        LocalDate lunes = lunesDe(ahora.toLocalDate()).plusWeeks(1);
        if (!ahora.isBefore(plazoDe(lunes))) {
            return lunes.plusWeeks(1);
        }
        return lunes;
    }
}
