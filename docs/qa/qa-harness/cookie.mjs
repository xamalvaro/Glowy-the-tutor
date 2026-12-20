import { encode } from "next-auth/jwt";
const t = await encode({ token: { email: process.argv[2], name: "QA", sub: "qa" }, secret: process.env.AUTH_SECRET, salt: "authjs.session-token" });
console.log(t);
