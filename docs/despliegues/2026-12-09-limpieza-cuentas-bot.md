# 9-dic-2026: limpieza de cuentas creadas por bots

El registro nativo de WordPress estuvo abierto con rol mayorista por defecto, y
lo cerramos el 9-dic (`9149b6e`). Por ahí entraron cuentas automáticas: sin
pedidos, sin datos de perfil y sin contraseña propia. El dueño aprobó
eliminarlas.

- La selección usa reglas estrictas y conservadoras, y una segunda
  verificación independiente de cada cuenta. Cualquier señal de uso real la
  excluye: pedidos, teléfono, dirección, actividad, sesiones o contenido.
- El borrado usa la función estándar de WordPress (`wp_delete_user`) en lotes
  pequeños. Vuelve a comprobar cada cuenta justo antes de borrarla.
- Corre solo en la franja nocturna sin pedidos, porque a pleno ritmo de día
  aumentaba la latencia del catálogo.
- Hay respaldo completo cifrado previo y una copia cifrada aparte de las
  tablas de usuarios.

Los detalles operativos, las cifras y los scripts están en el informe privado.
