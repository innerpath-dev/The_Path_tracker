// The Path Tracker - backend. No IDs or secrets here: they live in Script Properties.
var APP_VERSION = '2026-12-19 v0.1 hello';

function doGet(e) {
  return HtmlService.createHtmlOutputFromFile('Index')
    .setTitle('The Path Tracker')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

// Connection test: writes one row to a "Test" tab of the sheet named in Script Properties.
function saveTest() {
  var id = PropertiesService.getScriptProperties().getProperty('SHEET_ID');
  if (!id) throw new Error('SHEET_ID is missing in Script Properties');
  var ss = SpreadsheetApp.openById(id);
  var sh = ss.getSheetByName('Test') || ss.insertSheet('Test');
  sh.appendRow([new Date(), 'hello from the app', APP_VERSION]);
  return 'Saved at ' + Utilities.formatDate(new Date(), 'Asia/Kolkata', 'HH:mm:ss') + ' (' + APP_VERSION + ')';
}

// Run once by hand in the editor to approve permissions.
function authorizeOnce() {
  var id = PropertiesService.getScriptProperties().getProperty('SHEET_ID');
  SpreadsheetApp.openById(id).getName();
}
