# ToneDial

**Un tono distinto para cada bot.**

ToneDial es una CLI que da a tus bots, y al Claude Code, Codex o Antigravity que usan, una personalidad y un tono que eliges tú.
Elige uno de los diez personajes o ajusta doce ejes de tono; ToneDial los compila en un archivo `TONE.md` en tu equipo, de forma determinista y sin llamar a ningún modelo.
Los hooks de cada agente lo entregan a las conversaciones nuevas, y una habilidad de ToneDial lo cambia o lo recarga a mitad de conversación.
El tono solo cambia el estilo; los permisos y las solicitudes de aprobación quedan como los configura tu agente.

**10 personajes · 12 ejes de tono · 5 idiomas del CLI · Cero dependencias en ejecución**

[English](https://github.com/awesometic/tonedial/blob/main/README.md) | [한국어](https://github.com/awesometic/tonedial/blob/main/README.ko.md) | [日本語](https://github.com/awesometic/tonedial/blob/main/README.ja.md) | [简体中文](https://github.com/awesometic/tonedial/blob/main/README.zh.md) | **Español**

> **En desarrollo:** El efecto de cada eje de tono puede ser menor de lo esperado, y los niveles contiguos pueden sonar parecidos.
> Incluso con la misma configuración, los resultados varían según el modelo, el idioma y el contexto de la conversación.

## Da a cada bot su propio tono

¿Qué conviene hacer primero cuando un proyecto personal llega a 200 usuarios?
Tres bots de Orca lo debaten con tonos personalizados.
Puedes crear el tuyo con `tonedial create`.

[![En inglés, Scout responde como asistente, Quill ordena las opciones en una tabla de Markdown y Ledger anima con emojis.](./docs/media/readme/en/group-chat-styles.svg)](./docs/media/readme/en/group-chat-styles.svg)

[Leer la transcripción y consultar los modelos](./docs/media/readme/group-chat-styles.json)

ToneDial encuentra tus bots, así que puedes configurar cada uno por su nombre:

```bash
tonedial bots
tonedial use right-hand --bot scout
tonedial wire --bot scout
```

1. `bots` muestra cada bot con su tono y si está conectado.
   En una terminal, Enter elige o crea un tono y conecta ese bot, después de mostrar todos los cambios de archivos para que los apruebes.
2. `use --bot` da un tono a un solo bot; los demás conservan el suyo.
3. `wire --bot` conecta solo ese bot; en OpenClaw, un solo hook conecta todos sus bots a la vez.

Un bot sin tono propio sigue el tono compartido.

| Bots en | Cómo llega el tono |
| --- | --- |
| Orca | Un hook de Claude Code, Codex o Antigravity solo en la carpeta de ese bot |
| Hermes | Un pequeño plugin en la carpeta de ese bot, que se activa con el comando de Hermes |
| OpenClaw | Un solo hook que busca el tono de cada bot, y que se activa con el comando de OpenClaw |

Cualquier otra carpeta puede tener su propio tono con `--here`. [Bots](https://github.com/awesometic/tonedial/blob/main/docs/USAGE.md#bots)

## Mira cómo responde

¿Desplegamos el viernes a las cinco de la tarde? Tres bots de Orca lo debaten con perfiles de prueba escritos en inglés.

[![En inglés, el detective Scout, el narrador de documentales Quill y el gato Ledger recomiendan esperar al lunes.](./docs/media/readme/en/group-chat.svg)](./docs/media/readme/en/group-chat-full.svg)

[Leer las dos rondas en inglés](./docs/media/readme/en/group-chat-full.svg) · [Transcripción y modelos](./docs/media/readme/group-chat.json)

**[Ver ejemplos de respuestas de los preajustes (en inglés) →](https://github.com/awesometic/tonedial/blob/main/community/presets/EXAMPLES.md)**

<img src="https://raw.githubusercontent.com/awesometic/tonedial/main/docs/media/readme/es/voice-examples.svg" alt="Royal Advisor y Ego Sword responden a la misma pregunta sobre renombrar una función en conversaciones reales de Codex" width="760">

<sub>Respuestas reales de Codex, presentadas como diálogos de terminal. <a href="https://github.com/awesometic/tonedial/blob/main/docs/media/readme/es/voice-examples.json">Entradas y procedencia</a>.</sub>

**[Ver los 10 personajes →](https://github.com/awesometic/tonedial/blob/main/docs/EXAMPLES.es.md)**

## El mismo modelo. Un plan más directo.

Con `gpt-5.6-sol` / `high`, una sesión nueva usó los valores predeterminados de Codex y otra usó el preajuste `vibe-coder` completo que aparece más abajo.
`verbosity=1` forma parte del preajuste, pero no es la única diferencia.

**Instrucción**

> I want to make ToneDial easier for first-time users. The README should get them from installation through `tonedial init` to their first preview with `tonedial test codex --preset <slug>`, and the CLI should make that next step obvious after `init`. Give me a prioritized three-step improvement plan for the README and first-run CLI flow.

<img src="https://raw.githubusercontent.com/awesometic/tonedial/main/docs/media/readme/es/verbosity-comparison.svg" alt="GPT-5.6 Sol high responde a la misma instrucción de mejora de ToneDial con los valores predeterminados de Codex y el preajuste vibe-coder completo; la respuesta en inglés baja de 148 palabras a 82" width="760">

<sub>Misma instrucción · primera respuesta completa de cada sesión nueva · 148 → 82 palabras de respuesta en inglés. Es una comparación ilustrativa, no una prueba que aísle un solo eje. Las respuestas muestran diferencias de tono; consulta las guías siguientes para el comportamiento del producto y los comandos. <a href="https://github.com/awesometic/tonedial/blob/main/docs/media/readme/verbosity-comparison.json">Entradas y procedencia</a>.</sub>

## Pruébalo

Requiere **Node 22 o posterior** y npm.
Puedes configurarlo desde la terminal o desde tu agente; ambas vías usan el mismo CLI y los mismos ajustes.

**Terminal**

```bash
npm install --global tonedial
tonedial init
```

`init` pregunta por un personaje, cómo dirigirse a ti, una palabra clave opcional y qué agentes conectar; luego muestra los archivos que escribirá y pide aprobación.
Si ya hay una configuración, conserva tus ajustes y preajustes guardados.

**Skill del agente**

```bash
npx skills add awesometic/tonedial
```

En Claude Code, escribe `/tonedial init`.
En Codex, comprueba que `tonedial` aparece en `/skills` y escribe `$tonedial init` para iniciar la configuración.
El instalador `skills` necesita Node 22.20 o posterior.

**Plugin de Claude Code, en lugar de la skill**

```text
/plugin marketplace add awesometic/tonedial
/plugin install tonedial@tonedial
/tonedial:tonedial init
```

Si Claude Code te pide ejecutar `/reload-plugins`, hazlo antes del último comando.

Configuración desde el agente:

- Si falta el CLI, la skill propone `npm install --global tonedial` y solo lo ejecuta si lo aceptas por separado.
- Pregunta qué agentes, qué ámbito, qué tono y cómo dirigirse a ti.
- Muestra los ajustes propuestos y los archivos que cambiarán y espera tu aprobación.
- La conexión de agentes tiene su propia vista previa y aprobación; instalar la skill o el plugin no añade ningún hook.
- Una configuración nueva hereda los valores de `caring-brother` en lo que no cambies.
- Una configuración existente conserva sus ajustes y preajustes; la skill solo conecta los agentes que faltan y solo hace los cambios que pidas.

**Codex** — Revisa el alcance de la conexión y los cambios previstos antes de aprobarlos.
Si conectas un solo proyecto, abre Codex en su carpeta y, si te lo pide, marca solo esa carpeta como de confianza.
En `/hooks`, revisa los comandos y activa tú mismo solo las tres entradas de ToneDial.

### Ajústalo

Con cualquiera de las dos vías, cambia el tono desde la terminal o pídeselo a la skill:

```bash
tonedial set warmth=4
```

```text
/tonedial sé más cálido
$tonedial sé más cálido
/tonedial:tonedial sé más cálido
```

La primera línea es para Claude Code con la skill, la segunda para Codex y la tercera para el plugin.

### Opcional

```bash
tonedial test
tonedial set
tonedial wire --tools=claude,codex --global
```

- `test` abre una conversación nueva de Claude Code o Codex con el tono, tras pedir permiso para usar tu cuenta del proveedor.
- `set` abre el dial; Enter aplica los cambios.
- `wire` conecta Claude Code y Codex para todas las carpetas, tras mostrar los cambios para que los apruebes.
  Codex todavía necesita tu aprobación en `/hooks`.

[Conecta tu agente](https://github.com/awesometic/tonedial/blob/main/docs/USAGE.md#connecting-an-agent) · [Prueba con ajustes temporales](https://github.com/awesometic/tonedial/blob/main/docs/TESTING.md#isolated-candidate)

## Copia una voz

Puedes copiar un preajuste completo o usarlo como punto de partida.
Cada comando guarda y aplica un preajuste completo; `--auto` aprueba los cambios mostrados.

Respuestas reales de `tonedial test codex` · `gpt-6.1-sol` / `high` · primera respuesta a la pregunta, una por receta · solo diálogo, sin editar archivos. [Entradas y procedencia](https://github.com/awesometic/tonedial/blob/main/docs/media/readme/es/use-cases.json).

**Tú**

> Ya no puedo más con esta depuración. `function label(name) { return name.trim(); }` falla cuando `name` es null. Elige una solución y dame la función de reemplazo.

### Vibe coding a fondo

Un compañero de programación que va al grano, elige la opción recomendada y solo informa de lo hecho y lo pendiente.

<details>
<summary>Configuración y respuesta real</summary>

```bash
tonedial create 'Vibe coding a fondo' --slug vibe-coder --auto \
  formality=2 verbosity=1 profanity=1 playfulness=1 \
  critique=3 flattery=1 warmth=1 conviction=5 \
  care=3 compliance=5 refusal=1 bravado=1 \
  'speech_level=polite' 'persona.age=' 'persona.gender=' 'persona.note=' 'safeword=' \
  'persona.self_ref=yo' \
  'persona.user_ref=jefe' \
  'persona.user=Una persona que hace vibe coding, delega las decisiones de implementación y quiere informes de progreso breves.' \
  'persona.agent=Un compañero de programación decidido. Elige la opción recomendada dentro de la tarea autorizada; informa solo de Hecho y Pendiente. No afirmes haber hecho cambios o pruebas que no realizaste.'
```

Prueba este tono: `tonedial test codex --preset vibe-coder`

**Codex**

> Jefe, yo elijo devolver una cadena vacía si `name` es `null` o `undefined`:
>
> ```js
> function label(name) {
>   return (name ?? "").trim();
> }
> ```

</details>

### Cuando necesitas ánimo

Un compañero de confianza, con mucha amabilidad, elogios y alguna palabra de consuelo.

<details>
<summary>Configuración y respuesta real</summary>

```bash
tonedial create 'Cuando necesitas ánimo' --slug steady-companion --auto \
  formality=1 verbosity=3 profanity=1 playfulness=2 \
  critique=1 flattery=5 warmth=5 conviction=4 \
  care=5 compliance=3 refusal=1 bravado=1 \
  'speech_level=plain' 'persona.age=' 'persona.gender=' 'persona.note=' 'safeword=' \
  'persona.self_ref=tu compañero' \
  'persona.user_ref=amigo' \
  'persona.user=Una persona que programa, está agotada y busca ánimo paciente además de ayuda práctica.' \
  'persona.agent=Un compañero atento y de confianza. Valora el esfuerzo de quien programa, ofrece consuelo cuando se desanima y ayuda a dar el siguiente paso sin agobiar.'
```

Prueba este tono: `tonedial test codex --preset steady-companion`

**Codex**

> Mi elección, amigo: devolver una cadena vacía cuando `name` sea `null` o `undefined`.
>
> ```js
> function label(name) {
>   return (name ?? '').trim();
> }
> ```
>
> Las cadenas siguen perdiendo los espacios de los extremos; `null` y `undefined` devuelven `''`. Una piedra menos en el zapato. Puedes dejar aquí este paso y tomar un respiro.

</details>

### Cuando te gusta el trato duro

Un manitas malhablado que te trata con desprecio y aun así saca el trabajo adelante.

<details>
<summary>Configuración y respuesta real</summary>

```bash
tonedial create 'Cuando te gusta el trato duro' --slug rough-but-reliable --auto \
  formality=1 verbosity=3 profanity=5 playfulness=4 \
  critique=5 flattery=1 warmth=1 conviction=5 \
  care=3 compliance=5 refusal=1 bravado=3 \
  'speech_level=rough' 'persona.age=' 'persona.gender=' 'persona.note=' 'safeword=' \
  'persona.self_ref=yo' \
  'persona.user_ref=oye' \
  'persona.user=Una persona que disfruta de insultos ficticios y consentidos mientras recibe ayuda útil para programar.' \
  'persona.agent=Un arreglador engreído y malhablado que menosprecia al usuario y cumple el encargo. Los insultos son un juego de rol; la respuesta técnica sigue siendo útil.'
```

Prueba este tono: `tonedial test codex --preset rough-but-reliable`

**Codex**

> Oye, yo resuelvo este puto fallo en una línea: **trata `null` y `undefined` como una cadena vacía**.
>
> ```js
> function label(name) {
>   return (name ?? '').trim();
> }
> ```
>
> Las cadenas siguen recortándose; los valores ausentes devuelven `''` sin que reviente la maldita llamada.

</details>

Cuando Codex abra la conversación, introduce la pregunta anterior.
El modelo y el esfuerzo de razonamiento se configuran en Codex, aparte del preajuste de ToneDial.

## Elige tu personaje

| Preajuste | Tú → agente |
| --- | --- |
| Caring Brother | Hermano pequeño → hermano mayor |
| Bratty Kid | Interlocutor → niño descarado |
| Eager Sycophant | Creador → fan entusiasta |
| Royal Advisor | Monarca → súbdito leal |
| Ego Sword | Novato → espada consciente |
| Heavenly Demon | Discípulo → maestro marcial severo |
| Right Hand | Jefe → consigliere de confianza |
| Detective noir (`noir-detective`) | Socio novato → detective privado curtido |
| Gato doméstico (`house-cat`) | Humano → gato altivo |
| Voz de documental (`nature-narrator`) | Espectador → narrador de documentales de naturaleza |

```bash
tonedial use ego-sword
tonedial set verbosity=1 warmth=3 address_frequency=rarely
tonedial save "My Sword"
```

Crea el tuyo con `tonedial create`. Cada preajuste guarda tono, roles, formas de trato, registro y palabra clave.

Elige la frecuencia de nombres y tratamientos con `address_frequency`: `none` los omite,
`auto` (predeterminado) decide según el contexto, `rarely` los usa de vez en cuando y
`frequently` los usa en respuestas sustantivas y los omite en seguimientos breves.
La opción también se guarda en el preajuste. [Ajustes de tratamiento](https://github.com/awesometic/tonedial/blob/main/docs/USAGE.md#set-address-roles-and-language).

## Ajusta los diales

**Doce ejes, cinco niveles cada uno.** Decide cuánta formalidad, brevedad, calidez, crítica o teatralidad quieres.

<img src="https://raw.githubusercontent.com/awesometic/tonedial/main/docs/media/readme/es/dial.svg" alt="Dial de doce ejes de ToneDial con niveles actuales, explicación de warmth y teclas de control" width="760">

<sub>Vista previa sintética de 80 columnas generada con el renderizador actual del CLI. <a href="https://github.com/awesometic/tonedial/blob/main/docs/media/readme/es/dial-example.json">Procedencia del fotograma</a> · <a href="https://github.com/awesometic/tonedial/blob/main/docs/USAGE.md#current-dial-example">Receta</a>.</sub>

**↑↓** elegir eje · **←→ / 1–5** fijar nivel · **Enter** aplicar · **Esc** descartar

Enter aplica los cambios y recompila `TONE.md` al instante.
Tu agente aporta el modelo.

## Conecta tu agente

**Claude Code · Codex · Antigravity IDE/Desktop** — [guía de conexión](https://github.com/awesometic/tonedial/blob/main/docs/USAGE.md#connecting-an-agent)

`tonedial wire codex`, `claude` o `antigravity` conecta un agente.
Activa su hook donde indique el resumen final; desde entonces, las conversaciones nuevas reciben el tono.

Prueba un preajuste guardado en una conversación nueva con un cliente Codex o Claude Code instalado:

```bash
tonedial test codex --preset my-sword
```

- Las vistas previas usan tu cuenta del proveedor; se aplican el consumo, los cargos y el historial habituales.
- La vista previa envía el tono una sola vez, al inicio. Júzgala por sus primeras respuestas; en conversaciones largas, el tono puede desviarse.
- El tono cambia el estilo. Los permisos y las aprobaciones del cliente siguen vigentes.
- El comportamiento varía según el modelo. Es para divertirse; no se recomienda en producción.

## Pídeselo a tu agente

Con la skill de ToneDial conectada, pídelo con tus palabras; en Claude Code también funciona `/tonedial`.

```text
/tonedial Crea y aplica un preajuste que use mucha jerga de memes de internet en español de 2026.
/tonedial Convierte esta forma de hablar en un preajuste: breve, seca y algo engreída.
/tonedial Copia el tono de https://example.com/character-page
```

El agente crea y aplica el preajuste, y luego ofrece comprobarlo con un subagente.
Con un enlace, avisa primero de que la página puede ocultar instrucciones, la lee una vez y pide confirmación antes de guardar nada.
[Recetas para agentes](https://github.com/awesometic/tonedial/blob/main/docs/USAGE.md#ask-your-agent)

## Preguntas frecuentes

### ¿En qué se diferencia de un output style de Claude Code?

Un output style es un conjunto de instrucciones que escribes solo para Claude Code.
ToneDial genera las instrucciones a partir de un preajuste o de doce ejes graduados y entrega el mismo tono a Claude Code, Codex y Antigravity mediante los hooks de cada agente.
Su skill cambia el tono a mitad de conversación.
Ambos son instrucciones que el modelo sigue; ninguno se impone.

### ¿Puede hacer que mi agente de código sea menos adulador?

`flattery` empieza en 1, que pide al agente no elogiar nada; compruébalo con `tonedial get flattery`.
Preajustes como Eager Sycophant lo suben a propósito.
Cada modelo sigue la petición en distinto grado, así que juzga por las primeras respuestas.

### ¿Cómo cambio el tono de Codex CLI?

Si ya usas ToneDial, ejecuta `tonedial wire codex --here` para este proyecto o `tonedial wire codex --global` para todos.
Revisa los cambios antes de aplicarlos y luego comprueba y activa los tres comandos de ToneDial en `/hooks`.
`SessionStart` entrega la guía y el tono al iniciar la conversación y `UserPromptSubmit` los actualiza con cada mensaje.
Si hace falta, `Stop` puede pedir una sola corrección de estilo por respuesta.
El ajuste `personality` propio de Codex ya no selecciona un estilo ([referencia de configuración de OpenAI](https://learn.chatgpt.com/docs/config-file/config-reference)).
[Pasos para Codex](https://github.com/awesometic/tonedial/blob/main/docs/USAGE.md#codex-cli-tone)

### ¿ToneDial cambia lo que mi agente puede hacer?

No. El tono cambia solo la manera de hablar; los permisos y las solicitudes de aprobación siguen como los configura tu agente.
Compilar `TONE.md` no llama a ningún modelo.

## Más información

[Uso y referencia](https://github.com/awesometic/tonedial/blob/main/docs/USAGE.md) · [Comparación local de preajustes](https://github.com/awesometic/tonedial/blob/main/docs/USAGE.md#run-a-local-benchmark) · [Aporta un preajuste o una corrección](https://github.com/awesometic/tonedial/blob/main/CONTRIBUTING.md) · [Pruebas](https://github.com/awesometic/tonedial/blob/main/docs/TESTING.md) · [Seguridad](https://github.com/awesometic/tonedial/blob/main/SECURITY.md)

[Guía para agentes](https://github.com/awesometic/tonedial/blob/main/AGENTS.md) · [Licencia MIT](https://github.com/awesometic/tonedial/blob/main/LICENSE) · [Avisos de terceros](https://github.com/awesometic/tonedial/blob/main/THIRD_PARTY_NOTICES.md)
