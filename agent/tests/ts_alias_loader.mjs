// Lets Node run web/src/lesson/messages.ts as is: maps the "@/" import alias to web/src.
import { register } from "node:module";
register("./ts_alias_hooks.mjs", import.meta.url);
