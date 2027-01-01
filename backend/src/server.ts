import app from "./app";
const port = Number(process.env.PORT || 4000);
app.listen(port, () => console.log(`NEXORA Express API on http://localhost:${port}/api/health`));
