// Instalador do widget Don: baixa o widget do GitHub e cria o script "Don"
const r = new Request("https://raw.githubusercontent.com/ERizzatto/Don/main/widget/don-widget.js");
let code = "";
try { code = await r.loadString(); } catch (e) {}
const a = new Alert();
a.addAction("OK");
if (r.response && r.response.statusCode === 200 && code.startsWith("// Don — widget") && code.trimEnd().endsWith("// ==== fim do widget Don ====")) {
  let fm = FileManager.local();
  try { const ic = FileManager.iCloud(); if (ic.isFileStoredIniCloud(module.filename)) fm = ic; } catch (e) {}
  fm.writeString(module.filename.replace(/[^/]*$/, "Don.js"), code);
  a.title = "Widget instalado";
  a.message = "Volte para a lista de scripts e toque em “Don” para entrar com seu e-mail e senha. Este instalador pode ser apagado.";
} else {
  a.title = "Não deu certo";
  a.message = "Confira a internet e toque em ▶︎ de novo.";
}
await a.present();
