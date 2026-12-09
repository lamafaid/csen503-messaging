const contacts = [
  { name: "Lama", isGroup: false },
  { name: "Abdelrahman", isGroup: false },
  { name: "Farah", isGroup: false },
  { name: "Habiba", isGroup: false },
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