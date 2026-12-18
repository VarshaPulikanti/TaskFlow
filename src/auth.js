import {
  randomBytes,
  scryptSync,
  timingSafeEqual,
  createHmac,
} from "node:crypto";
export function hash(password, salt = randomBytes(16).toString("hex")) {
  return salt + ":" + scryptSync(password, salt, 64).toString("hex");
}
export function verify(password, stored) {
  try {
    const [salt] = stored.split(":");
    return timingSafeEqual(
      Buffer.from(hash(password, salt)),
      Buffer.from(stored),
    );
  } catch {
    return false;
  }
}
const enc = (x) => Buffer.from(JSON.stringify(x)).toString("base64url");
export function token(id, secret) {
  const body =
    enc({ alg: "HS256", typ: "JWT" }) +
    "." +
    enc({ sub: id, exp: Math.floor(Date.now() / 1000) + 86400 });
  return (
    body + "." + createHmac("sha256", secret).update(body).digest("base64url")
  );
}
export function decode(t, secret) {
  try {
    const [h, p, s, ...rest] = t.split(".");
    if (
      rest.length ||
      !timingSafeEqual(
        Buffer.from(s),
        Buffer.from(
          createHmac("sha256", secret)
            .update(h + "." + p)
            .digest("base64url"),
        ),
      )
    )
      return null;
    const x = JSON.parse(Buffer.from(p, "base64url"));
    return x.exp > Date.now() / 1000 ? x.sub : null;
  } catch {
    return null;
  }
}
