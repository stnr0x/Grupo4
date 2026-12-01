package ar.edu.pp1.pedidos.servicio;

import java.awt.Color;
import java.awt.Graphics2D;
import java.awt.RenderingHints;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Iterator;
import java.util.UUID;

import javax.imageio.ImageIO;
import javax.imageio.ImageReader;
import javax.imageio.stream.ImageInputStream;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import org.springframework.web.multipart.MultipartFile;

import ar.edu.pp1.pedidos.excepcion.ReglaNegocioException;

// Guarda en disco las imagenes de los platos que sube el administrador.
// - La carpeta la dice app.imagenes.dir (por defecto backend/imagenes, fuera del repo).
// - Spring la publica en app.imagenes.url (ver config/ImagenesConfig).
// - En la tabla plato, la columna imagen guarda esa URL.
// Por seguridad no se confia en lo que manda el navegador:
//   el nombre del archivo lo inventa el backend (UUID) y el tipo se averigua
//   leyendo el archivo: solo pasa si de verdad es un JPG o un PNG.
@Component
public class AlmacenImagenes {

    private static final int LADO_PERFIL = 256;
    private static final long MAX_PIXELES = 25_000_000L; // 25 megapixeles

    private final Path carpeta;
    private final String urlBase;

    public AlmacenImagenes(@Value("${app.imagenes.dir}") String dir,
            @Value("${app.imagenes.url}") String urlBase) {
        this.carpeta = Path.of(dir).toAbsolutePath().normalize();
        this.urlBase = urlBase.endsWith("/") ? urlBase : urlBase + "/";
    }

    public Path getCarpeta() {
        return carpeta;
    }

    // guarda la imagen y devuelve la URL para la columna plato.imagen
    public String guardar(MultipartFile archivo) {
        byte[] bytes;
        try {
            bytes = archivo.getBytes();
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }

        String extension = formatoReal(bytes);
        if (extension == null) {
            throw new ReglaNegocioException("La imagen tiene que ser un archivo JPG o PNG.");
        }

        String nombre = UUID.randomUUID() + "." + extension;
        try {
            Files.createDirectories(carpeta);
            Files.write(carpeta.resolve(nombre), bytes);
        } catch (IOException e) {
            throw new UncheckedIOException("No se pudo guardar la imagen", e);
        }
        return urlBase + nombre;
    }

    // ---------- foto de perfil ----------
    // La tabla usuario no tiene columna para la foto: se guarda como perfil-{id}.png
    // en la misma carpeta. Se recorta cuadrada y se achica a 256 x 256.

    public void guardarPerfil(Long idUsuario, MultipartFile archivo) {
        byte[] bytes;
        try {
            bytes = archivo.getBytes();
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
        if (formatoReal(bytes) == null) {
            throw new ReglaNegocioException("La foto tiene que ser un archivo JPG o PNG.");
        }

        BufferedImage original = leerImagen(bytes);
        int lado = Math.min(original.getWidth(), original.getHeight());
        int x = (original.getWidth() - lado) / 2;
        int y = (original.getHeight() - lado) / 2;

        BufferedImage foto = new BufferedImage(LADO_PERFIL, LADO_PERFIL, BufferedImage.TYPE_INT_RGB);
        Graphics2D g = foto.createGraphics();
        g.setColor(Color.WHITE); // fondo, por si el PNG es transparente
        g.fillRect(0, 0, LADO_PERFIL, LADO_PERFIL);
        g.setRenderingHint(RenderingHints.KEY_INTERPOLATION, RenderingHints.VALUE_INTERPOLATION_BILINEAR);
        g.drawImage(original, 0, 0, LADO_PERFIL, LADO_PERFIL, x, y, x + lado, y + lado, null);
        g.dispose();

        try {
            Files.createDirectories(carpeta);
            ImageIO.write(foto, "png", archivoPerfil(idUsuario).toFile());
        } catch (IOException e) {
            throw new UncheckedIOException("No se pudo guardar la foto", e);
        }
    }

    public void borrarPerfil(Long idUsuario) {
        try {
            Files.deleteIfExists(archivoPerfil(idUsuario));
        } catch (IOException e) {
            throw new UncheckedIOException("No se pudo borrar la foto", e);
        }
    }

    private Path archivoPerfil(Long idUsuario) {
        return carpeta.resolve("perfil-" + idUsuario + ".png");
    }

    // abre la imagen, controlando antes su tamaño (una imagen chica en disco puede ser enorme en memoria)
    private BufferedImage leerImagen(byte[] bytes) {
        try (ImageInputStream entrada = ImageIO.createImageInputStream(new ByteArrayInputStream(bytes))) {
            ImageReader lector = ImageIO.getImageReaders(entrada).next();
            try {
                lector.setInput(entrada);
                if ((long) lector.getWidth(0) * lector.getHeight(0) > MAX_PIXELES) {
                    throw new ReglaNegocioException("La foto es demasiado grande: usá una más chica.");
                }
                return lector.read(0);
            } finally {
                lector.dispose();
            }
        } catch (IOException e) {
            throw new ReglaNegocioException("No se pudo leer la foto: probá con otra.");
        }
    }

    // borra la imagen si es una de las que subio el admin (las de assets/img no se tocan)
    public void borrarSiEsNuestra(String url) {
        if (url == null || !url.startsWith(urlBase)) {
            return;
        }
        Path archivo = carpeta.resolve(url.substring(urlBase.length())).normalize();
        if (!archivo.startsWith(carpeta)) {
            return; // nunca borrar algo fuera de la carpeta de imagenes
        }
        try {
            Files.deleteIfExists(archivo);
        } catch (IOException e) {
            // si no se pudo borrar el archivo, el plato igual queda borrado
        }
    }

    // "jpg", "png" o null si los bytes no son una imagen de esos tipos
    private String formatoReal(byte[] bytes) {
        try (ImageInputStream entrada = ImageIO.createImageInputStream(new ByteArrayInputStream(bytes))) {
            if (entrada == null) {
                return null;
            }
            Iterator<ImageReader> lectores = ImageIO.getImageReaders(entrada);
            if (!lectores.hasNext()) {
                return null;
            }
            String formato = lectores.next().getFormatName().toLowerCase();
            if (formato.equals("jpeg") || formato.equals("jpg")) {
                return "jpg";
            }
            if (formato.equals("png")) {
                return "png";
            }
            return null;
        } catch (IOException e) {
            return null;
        }
    }
}
