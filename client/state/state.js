// Filled from the server after login (GET /api/users), plus groups and anyone in the history.
const contacts = [
  { name: "Project Team", isGroup: true, members: [] },
];
const chatLogs = {};
let currentContact = "";
let currentProtocol = 1;
let currentTab = "All";
let searchText = "";
let myName = "";
const outbox = [];
let cryptoKey = null;
const unread = {};
let authToken = "";