# CRM do escritório

Sistema de gestão da Kélita Cavalcante Advocacia: leads, processos, publicações e painel.

- **Site:** GitHub Pages (`index.html`, `app.js`, `djen.js`), sem etapa de build.
- **Login e dados:** Firebase (login Google e Cloud Firestore). Nenhum dado de cliente fica neste repositório.
- **Acesso:** definido na regra do Firestore, por e-mail. A configuração em `app.js` é o identificador público do projeto, não uma senha.
- **Publicações:** API pública do Comunica PJe (CNJ), lida pelo navegador. Processos sigilosos guardam só a movimentação.
