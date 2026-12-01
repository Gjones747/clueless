// First boot only: creates the backend's login, limited to read/write on the clueless db.
db.getSiblingDB("clueless").createUser({
  user: "clueless",
  pwd: process.env.MONGO_APP_PASSWORD,
  roles: [{ role: "readWrite", db: "clueless" }],
});
