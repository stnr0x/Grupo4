// datos que vienen de datos.js (se llenan en cargarDatos)
let platos = [];
let menusDia = [];
let menuPlatos = [];
let pedidos = [];
let usuarios = [];
let feriados = [];

//seleccionamos los elementos que ya existe en el html
const selectSemana = document.querySelector('#semana');
const selectDia = document.querySelector('#dia');
const cajaError = document.querySelector('#error-consolidado');
const mensajeExito = document.querySelector('#mensaje-exito');
const cajaEstado = document.querySelector('#estado-consolidado');
const resultado = document.querySelector('#resultado-consolidado');

const TODA_LA_SEMANA = ''; // valor de "Toda la semana" en el select del dia

// nombresLindos, nombreDia, formatearFecha, textoSemana, calcularPlazo y textoPlazo estan en datos.js

// funcion que muestra un mensaje de estado (cargando, vacio o error) y esconde el resultado
function mostrarMensaje(texto, tipo) {
    cajaEstado.innerHTML = `<p class="mensaje ${tipo}">${texto}</p>`;
    resultado.classList.add('oculto');
}

// funcion que trae los datos y arma las listas para elegir
async function cargarDatos() {
    mostrarMensaje('Cargando datos...', 'cargando'); // estado cargando, antes del await

    try {
        const usuario = await exigirSesion(true); // solo el usuario del restaurante (datos.js)
        if (usuario === null) {
            return; // no hay sesion: ya se fue al login
        }

        platos = await obtenerPlatos(); // las funciones obtener... estan en datos.js
        menuPlatos = await obtenerMenuPlatos();
        feriados = await obtenerFeriados();
        usuarios = await obtenerUsuarios();
        menusDia = (await obtenerMenusDia()).filter(menu => menu.publicado); // solo los menus publicados
        pedidos = await obtenerPedidos(); // ya vienen confirmados si se vencio el plazo

        if (menusDia.length === 0) {
            mostrarMensaje('Todavía no hay menús publicados para consolidar.', 'vacio'); // estado vacio
            return;
        }

        cargarSemanas();
        cajaEstado.innerHTML = ''; // saca el mensaje de cargando
    } catch (error) {
        console.error('No se pudieron cargar los datos:', error); // para el programador
        mostrarMensaje('No pudimos cargar los datos. Probá recargar la página.', 'error'); // estado error
    }
}

// ---------- listas para elegir ----------

// el proximo dia habil: hoy se le pasa al restaurante lo de mañana.
// El viernes propone el lunes, y saltea los feriados.
function proximoDiaHabil() {
    let fecha = sumarDias(fechaTexto(ahora()), 1);
    while (feriados.includes(fecha) || fecha > viernesDe(fecha)) { // despues del viernes: fin de semana
        fecha = sumarDias(fecha, 1);
    }
    return fecha;
}

// llena el select con las semanas que tienen menu publicado (la mas nueva primero)
// y deja elegida la del proximo dia habil
function cargarSemanas() {
    const semanas = [];
    for (const menu of menusDia) {
        if (!semanas.includes(lunesDe(menu.fecha))) {
            semanas.push(lunesDe(menu.fecha));
        }
    }
    semanas.sort().reverse();

    let html = '';
    for (const lunes of semanas) {
        html = html + `<option value="${lunes}">${textoSemana(lunes)}</option>`;
    }
    selectSemana.innerHTML = html;

    const lunesHabil = lunesDe(proximoDiaHabil());
    selectSemana.value = semanas.includes(lunesHabil) ? lunesHabil : semanas[0];
    cargarDias();
}

// llena el select con los dias de la semana elegida
function cargarDias() {
    let html = `<option value="${TODA_LA_SEMANA}">Toda la semana</option>`;
    for (const menu of menusDeLaSemana(selectSemana.value)) {
        html = html + `<option value="${menu.fecha}">${textoDia(menu.fecha)}</option>`;
    }
    selectDia.innerHTML = html;

    const habil = proximoDiaHabil();
    const estaHabil = menusDeLaSemana(selectSemana.value).some(menu => menu.fecha === habil);
    selectDia.value = estaHabil ? habil : TODA_LA_SEMANA;
}

selectSemana.addEventListener('change', cargarDias);

// ---------- calculos ----------

// ej: 'Miércoles 02/12'
function textoDia(fecha) {
    return `${nombresLindos[nombreDia(fecha)]} ${formatearFecha(fecha)}`;
}

// menus publicados de una semana, de lunes a viernes
function menusDeLaSemana(lunes) {
    return menusDia
        .filter(menu => lunesDe(menu.fecha) === lunes)
        .sort((a, b) => a.fecha.localeCompare(b.fecha));
}

// devuelve los pedidos de una semana con cierto estado
function pedidosDeLaSemana(lunes, estado) {
    return pedidos.filter(pedido =>
        pedido.estado === estado &&
        lunesDe(pedido.pedidoDias[0].fechaEntrega) === lunes
    );
}

function nombreEmpleado(idUsuario) {
    const usuario = usuarios.find(u => u.id === idUsuario);
    return usuario === undefined ? 'Empleado ' + idUsuario : `${usuario.apellido}, ${usuario.nombre}`;
}

// ---------- dibujar ----------

// tabla de cantidades: una fila por plato y una columna por dia.
// Los numeros los cuenta MySQL: GET /api/consolidado?fecha= (cruce 2, COUNT ... GROUP BY sobre pedido_dia)
async function renderCantidades(menus) {
    const conteos = [];
    for (const menu of menus) {
        conteos.push(await obtenerConsolidado(menu.fecha)); // [{ plato, porciones }]
    }

    const idsMenus = menus.map(menu => menu.id);
    const ofrecidos = platos.filter(plato =>
        menuPlatos.some(mp => mp.idPlato === plato.id && idsMenus.includes(mp.idMenuDia)));

    const totalPorDia = menus.map(() => 0);
    let filas = '';
    for (const plato of ofrecidos) {
        let celdas = '';
        let totalPlato = 0;
        for (let i = 0; i < menus.length; i++) {
            const fila = conteos[i].find(c => c.plato === plato.nombre);
            const cantidad = fila === undefined ? 0 : fila.porciones; // si nadie lo pidio, no viene: es 0
            totalPlato = totalPlato + cantidad;
            totalPorDia[i] = totalPorDia[i] + cantidad;
            celdas = celdas + `<td class="numero">${cantidad === 0 ? '–' : cantidad}</td>`;
        }
        if (menus.length > 1) {
            celdas = celdas + `<td class="numero total">${totalPlato}</td>`;
        }
        filas = filas + `<tr class="${totalPlato === 0 ? 'sin-pedidos' : ''}"><td>${escaparHtml(plato.nombre)}</td>${celdas}</tr>`;
    }

    const total = totalPorDia.reduce((suma, n) => suma + n, 0);
    let cabecera = '<th>Plato</th>';
    let pie = '<td>Total del día</td>';
    for (let i = 0; i < menus.length; i++) {
        cabecera = cabecera + `<th class="numero">${textoDia(menus[i].fecha)}</th>`;
        pie = pie + `<td class="numero">${totalPorDia[i]}</td>`;
    }
    if (menus.length > 1) {
        cabecera = cabecera + '<th class="numero">Total</th>';
        pie = pie + `<td class="numero">${total}</td>`;
    }
    document.querySelector('#cabecera-cantidades').innerHTML = `<tr>${cabecera}</tr>`;
    document.querySelector('#lista-cantidades').innerHTML = filas + `<tr class="total-dia">${pie}</tr>`;
}

// grilla de pedidos: una fila por empleado y una columna por dia, con la nota
function renderGrilla(confirmados, menus) {
    const ordenados = [...confirmados].sort((a, b) =>
        nombreEmpleado(a.idUsuario).localeCompare(nombreEmpleado(b.idUsuario), 'es'));

    let cabecera = '<th>Empleado</th>';
    for (const menu of menus) {
        cabecera = cabecera + `<th>${textoDia(menu.fecha)}</th>`;
    }

    let filas = '';
    for (const pedido of ordenados) {
        let celdas = '';
        for (const menu of menus) {
            const pd = pedido.pedidoDias.find(linea => linea.fechaEntrega === menu.fecha);
            if (pd === undefined) {
                celdas = celdas + '<td class="vacia">–</td>'; // ese dia no viene
                continue;
            }
            const plato = platos.find(p => p.id === pd.idPlato);
            const nota = pd.comentario ? `<em class="nota-cocina">${escaparHtml(pd.comentario)}</em>` : ''; // nota para la cocina
            celdas = celdas + `<td>${escaparHtml(plato.nombre)}${nota}</td>`;
        }
        filas = filas + `<tr><td class="empleado">${escaparHtml(nombreEmpleado(pedido.idUsuario))}</td>${celdas}</tr>`;
    }
    document.querySelector('#cabecera-pedidos').innerHTML = `<tr>${cabecera}</tr>`;
    document.querySelector('#lista-consolidado').innerHTML = filas;
}

// totales de cada plato en toda la semana
function renderTotales(confirmados) {
    const diasPedidos = confirmados.flatMap(pedido => pedido.pedidoDias);
    let html = '';

    for (const plato of platos) {
        const cantidad = diasPedidos.filter(pd => pd.idPlato === plato.id).length; // filtrar y contar
        if (cantidad > 0) {
            html = html + `<li><span>${escaparHtml(plato.nombre)}</span> <strong>× ${cantidad}</strong></li>`;
        }
    }

    document.querySelector('#totales-semana').innerHTML = html;
    document.querySelector('#total-empleados').textContent = confirmados.length; // un pedido por empleado por semana
    document.querySelector('#total-menus').textContent = diasPedidos.length; // cada dia pedido es un menu
}

// ---------- generar ----------

// genera el consolidado de una semana, o de un dia. Devuelve true si hay algo para mostrar
async function generar(lunes, dia) {
    limpiarError();
    ocultarExito();

    try {
        pedidos = await obtenerPedidos(); // siempre con lo ultimo de la base
        let menus = menusDeLaSemana(lunes);
        let confirmados = pedidosDeLaSemana(lunes, 'CONFIRMADO');
        if (dia !== TODA_LA_SEMANA) {
            menus = menus.filter(menu => menu.fecha === dia);
            confirmados = confirmados.filter(pedido => pedido.pedidoDias.some(pd => pd.fechaEntrega === dia));
        }

        mostrarAvisoProvisorio(lunes);

        if (confirmados.length === 0) {
            mostrarMensaje(`Todavía no hay pedidos confirmados para ${dia === TODA_LA_SEMANA ? 'esa semana' : 'ese día'}.`, 'vacio'); // estado vacio
            return false;
        }

        await renderCantidades(menus);
        renderGrilla(confirmados, menus);
        renderTotales(confirmados);
    } catch (error) {
        console.error('No se pudo generar el consolidado:', error);
        mostrarMensaje('No pudimos generar el consolidado. Probá de nuevo.', 'error');
        return false;
    }

    const esSemanal = dia === TODA_LA_SEMANA;
    document.querySelector('#titulo-planilla').textContent = esSemanal
        ? `Consolidado semanal · ${textoSemana(lunes)}`
        : `Consolidado diario · ${textoDia(dia)}`;
    document.querySelector('#subtitulo-planilla').textContent =
        `Byte — Sistema de Pedidos de Almuerzo · Generado el ${ahora().toLocaleString('es-AR', { dateStyle: 'short', timeStyle: 'short' })}`;
    document.querySelector('#seccion-totales').classList.toggle('oculto', !esSemanal); // los totales son de la semana
    cajaEstado.innerHTML = '';
    resultado.classList.remove('oculto');
    return true;
}

// mientras no cierre el plazo, los numeros todavia pueden cambiar
function mostrarAvisoProvisorio(lunes) {
    const aviso = document.querySelector('#aviso-pendientes');
    const plazo = calcularPlazo(lunes);
    if (ahora() >= plazo) {
        aviso.classList.add('oculto');
        return;
    }
    const pendientes = pedidosDeLaSemana(lunes, 'BORRADOR').length;
    let texto = `Provisorio: los pedidos se pueden cambiar hasta el ${textoPlazo(plazo)}.`;
    if (pendientes > 0) {
        texto = texto + ` Hay ${pendientes} pendiente(s) que no están incluidos y se confirman solos al cierre.`;
    }
    aviso.textContent = texto;
    aviso.classList.remove('oculto');
}

// ---------- botones ----------

document.querySelector('#btn-generar').addEventListener('click', async function () {
    if (selectSemana.value === '') {
        mostrarError('Elegí una semana.');
        return;
    }
    const listo = await generar(selectSemana.value, selectDia.value);
    if (listo) {
        mostrarExito('Consolidado generado con éxito.');
    }
});

// arma la planilla y abre la ventana de impresion (ahi se elige "Guardar como PDF")
async function imprimir(dia, orientacion) {
    if (selectSemana.value === '') {
        mostrarError('Elegí una semana.');
        return;
    }
    const listo = await generar(selectSemana.value, dia);
    if (listo) {
        document.querySelector('#hoja-pdf').textContent = `@page { size: A4 ${orientacion}; margin: 12mm; }`;
        window.print();
    }
}

document.querySelector('#btn-pdf-semanal').addEventListener('click', function () {
    imprimir(TODA_LA_SEMANA, 'landscape'); // apaisado: entra una columna por dia
});

document.querySelector('#btn-pdf-diario').addEventListener('click', function () {
    if (selectDia.value === TODA_LA_SEMANA) {
        mostrarError('Elegí un día para el PDF diario.');
        return;
    }
    imprimir(selectDia.value, 'portrait');
});

//funcion para mostrar el mensaje de error
function mostrarError(mensaje) {
    ocultarExito();
    cajaError.textContent = mensaje;//pone el texto de error
    cajaError.classList.add('visible');//agrega la clase para que se vea con el estilo del css
}
//funcion para limpiar el error
function limpiarError() {
    cajaError.textContent = '';//aca borra el texto de error
    cajaError.classList.remove('visible');//aca quita la clase para que no se vea el error
}
//funcion para mostrar el mensaje de exito
function mostrarExito(mensaje) {
    mensajeExito.textContent = mensaje;//pone el texto de exito
    mensajeExito.classList.add('visible');// aca lo hace visible
}
//funcion para ocultar el mensaje de exito
function ocultarExito() {
    mensajeExito.textContent = '';
    mensajeExito.classList.remove('visible');
}

cargarDatos(); // arranca la carga al abrir la pagina
