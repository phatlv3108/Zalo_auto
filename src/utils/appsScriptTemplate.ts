export const APPS_SCRIPT_TEMPLATE = `/**
 * Google Apps Script Web App cho ZaloWork Report (2 chiều: Đọc Sheet + Nhận Webhook Zalo Bot)
 *
 * 1. doGet(e): Trả về dữ liệu Raw_Logs & Reports cho Web App
 *    - GET không tham số (hoặc ?sheet=all): trả về cả Raw_Logs và Reports
 *    - GET ?sheet=Raw_Logs hoặc ?sheet=Reports: trả về từng sheet
 *
 * 2. doPost(e): Nhận tin nhắn từ Zalo Bot Webhook và tự động ghi vào tab Raw_Logs
 */
function doGet(e) {
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sheetParam = (e && e.parameter && e.parameter.sheet) ? String(e.parameter.sheet).trim() : '';

    if (sheetParam && sheetParam.toLowerCase() !== 'all') {
      var targetSheet = ss.getSheetByName(sheetParam);
      if (!targetSheet) {
        return jsonResponse({ error: 'Không tìm thấy sheet: ' + sheetParam, data: [] });
      }
      return jsonResponse({ sheet: sheetParam, data: readSheetAsObjects(targetSheet) });
    }

    var rawLogsSheet = ss.getSheetByName('Raw_Logs');
    var reportsSheet = ss.getSheetByName('Reports');

    return jsonResponse({
      raw_logs: rawLogsSheet ? readSheetAsObjects(rawLogsSheet) : [],
      reports: reportsSheet ? readSheetAsObjects(reportsSheet) : []
    });
  } catch (err) {
    return jsonResponse({ error: err.message });
  }
}

/**
 * Nhận sự kiện Webhook trực tiếp từ Zalo Bot (hoặc chuyển tiếp từ ZaloWork Report)
 * và tự động ghi dòng mới vào tab Raw_Logs.
 */
function doPost(e) {
  try {
    var rawBody = (e && e.postData && e.postData.contents) ? e.postData.contents : '{}';
    var payload = JSON.parse(rawBody);

    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = ss.getSheetByName('Raw_Logs');
    if (!sheet) {
      sheet = ss.insertSheet('Raw_Logs');
      sheet.appendRow(['Timestamp', 'Sender', 'Group', 'Message', 'Chat_ID', 'Event']);
    }

    var msgObj = payload.message || payload.result || {};
    var senderObj = payload.sender || msgObj.from || {};
    var chatObj = msgObj.chat || payload.chat || {};

    var eventName = payload.event_name || payload.event || 'message.text.received';
    var chatId = String(chatObj.id || senderObj.id || payload.chat_id || '');
    var senderName = String(
      senderObj.display_name ||
      senderObj.name ||
      senderObj.username ||
      payload.senderName ||
      (chatId ? 'Zalo #' + chatId.slice(-6) : 'Zalo User')
    );
    var groupName = String(chatObj.title || payload.group || 'Zalo Bot');
    var text = String(msgObj.text || payload.text || payload.message_text || '').trim();

    if (!text && eventName) {
      text = '[' + eventName + ']';
    }

    var timestamp = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'dd/MM/yyyy HH:mm');
    sheet.appendRow([timestamp, senderName, groupName, text, chatId, eventName]);

    return jsonResponse({ ok: true, saved: true, timestamp: timestamp });
  } catch (err) {
    return jsonResponse({ ok: false, error: err.message });
  }
}

function readSheetAsObjects(sheet) {
  var values = sheet.getDataRange().getValues();
  if (!values || values.length < 2) return [];
  var headers = values[0].map(function (h) { return String(h).trim(); });
  var rows = [];

  for (var i = 1; i < values.length; i++) {
    var row = values[i];
    var isEmpty = row.every(function (cell) { return cell === '' || cell === null; });
    if (isEmpty) continue;

    var obj = {};
    for (var j = 0; j < headers.length; j++) {
      var key = headers[j] || ('col_' + (j + 1));
      var val = row[j];
      if (val instanceof Date) {
        obj[key] = Utilities.formatDate(val, Session.getScriptTimeZone(), 'dd/MM/yyyy HH:mm');
      } else {
        obj[key] = val;
      }
    }
    rows.push(obj);
  }
  return rows;
}

function jsonResponse(payload) {
  return ContentService
    .createTextOutput(JSON.stringify(payload))
    .setMimeType(ContentService.MimeType.JSON);
}`;
