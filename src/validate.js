export function validate(body) {
  const { type, payload = {}, priority = 5, delay = 0, retries = 3 } = body;
  if (
    !["report", "uppercase", "flaky", "invoice", "csv", "image"].includes(type)
  )
    throw Error("Unknown task type");
  if (!payload || typeof payload !== "object" || Array.isArray(payload))
    throw Error("Payload must be an object");
  for (const [name, value, max] of [
    ["priority", priority, 10],
    ["delay", delay, 86400000],
    ["retries", retries, 5],
  ])
    if (!Number.isInteger(value) || value < 0 || value > max)
      throw Error(`Invalid ${name}`);
  if (priority === 0) throw Error("Priority must be 1–10");
  if (
    type === "uppercase" &&
    (typeof payload.text !== "string" || payload.text.length > 10000)
  )
    throw Error("Provide text up to 10000 characters");
  if (
    type === "report" &&
    (!Array.isArray(payload.values) ||
      payload.values.length > 1000 ||
      !payload.values.every(
        (v) =>
          typeof v === "number" && Number.isFinite(v) && Math.abs(v) <= 1e12,
      ))
  )
    throw Error("Provide up to 1000 numeric values");
  const validItem = (r, key) =>
    r &&
    typeof r[key] === "string" &&
    r[key].length > 0 &&
    r[key].length <= 100 &&
    Number.isInteger(r.quantity) &&
    r.quantity > 0 &&
    r.quantity <= 10000 &&
    Number.isInteger(r.unitPriceCents) &&
    r.unitPriceCents >= 0 &&
    r.unitPriceCents <= 100000000;
  if (
    type === "invoice" &&
    (typeof payload.customer !== "string" ||
      !payload.customer.trim() ||
      payload.customer.length > 100 ||
      !Array.isArray(payload.items) ||
      !payload.items.length ||
      payload.items.length > 100 ||
      !payload.items.every((r) => validItem(r, "name")))
  )
    throw Error("Invalid invoice customer or items");
  if (
    type === "csv" &&
    (!Array.isArray(payload.rows) ||
      !payload.rows.length ||
      payload.rows.length > 1000 ||
      !payload.rows.every((r) => validItem(r, "product")))
  )
    throw Error("Invalid sales rows");
  if (
    type === "image" &&
    (typeof payload.base64 !== "string" ||
      !payload.base64.length ||
      payload.base64.length > 2800000 ||
      !/^[A-Za-z0-9+/]+={0,2}$/.test(payload.base64) ||
      !["width", "height"].every(
        (k) =>
          Number.isInteger(payload[k]) && payload[k] >= 1 && payload[k] <= 2048,
      ))
  )
    throw Error("Invalid image or dimensions");
  return { type, payload, priority, delay, retries };
}
export function execute(type, payload, attempt) {
  if (type === "uppercase") return { text: payload.text.toUpperCase() };
  if (type === "report")
    return {
      count: payload.values.length,
      sum: payload.values.reduce((a, b) => a + b, 0),
    };
  if (type === "flaky") {
    if (attempt < 2) throw Error("Simulated temporary failure");
    return { message: "Recovered successfully" };
  }
  throw Error("Unknown task");
}
