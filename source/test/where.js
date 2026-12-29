/* 檔案放在哪裡：測試在 source/test/，做好的網頁在儲存庫最外層 */
const path = require('path'), top = path.join(__dirname, '../..'), tool = path.join(top, 'IEP會議排程小幫手.html');
module.exports = { top, src: path.join(__dirname, '../src'), tool, url: require('url').pathToFileURL(tool).href };
