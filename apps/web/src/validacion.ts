import { z } from 'zod';

/*
 * Zod compila sus esquemas con `eval` si el navegador le deja. Las cabeceras de seguridad lo impiden,
 * y hasta el intento sale como error en la consola. Hay que decirlo antes de crear el primer esquema.
 */
z.config({ jitless: true });
