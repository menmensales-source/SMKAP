using System;
using System.Collections;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Printing;
using System.IO;
using System.Net;
using System.Text;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows.Forms;

namespace SmkapPrintStation
{
    internal static class Program
    {
        [STAThread]
        private static void Main()
        {
            // Force TLS 1.2 for Google / Firebase HTTPS endpoints on .NET Framework 4.x
            ServicePointManager.SecurityProtocol = (SecurityProtocolType)3072 | SecurityProtocolType.Tls12;
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            Application.Run(new MainForm());
        }
    }

    public class PrintConfig
    {
        public string firebaseApiKey { get; set; }
        public string firebaseProjectId { get; set; }
        public string staffPhone { get; set; }
        public string koperasiName { get; set; }
        public string printerName { get; set; }
        public int paperWidthMm { get; set; }
        public int autoRefreshSeconds { get; set; }

        public PrintConfig()
        {
            firebaseApiKey = "";
            firebaseProjectId = "";
            staffPhone = "";
            koperasiName = "Koperasi SMK Air Putih (Kuantan)";
            printerName = "";
            paperWidthMm = 80;
            autoRefreshSeconds = 0;
        }
    }

    public class LineItemModel
    {
        public string skuId;
        public string nameMs;
        public string nameZh;
        public double unitPrice;
        public int orderedQty;
        public int packedQty;
        public string reason;
    }

    public class ParcelModel
    {
        public string id;
        public string childName;
        public string className;
        public string formLevel;
        public List<LineItemModel> items = new List<LineItemModel>();
    }

    public class OrderModel
    {
        public string id;
        public int queueNumber;
        public string queueCode;
        public string parentName;
        public string parentPhone;
        public string status;
        public double totalOrdered;
        public double totalPacked;
        public bool hasAdjustments;
        public bool labelPrinted;
        public long labelPrintedAt;
        public string acceptedBy;
        public List<ParcelModel> parcels = new List<ParcelModel>();

        public string ChildrenSummary()
        {
            var list = new List<string>();
            for (int i = 0; i < parcels.Count; i++)
            {
                var p = parcels[i];
                list.Add(string.Format("{0}({1})", p.childName, p.formLevel));
            }
            return string.Join(", ", list.ToArray());
        }
    }

    public class FirebaseRestClient
    {
        private readonly JavaScriptSerializer _json = new JavaScriptSerializer { MaxJsonLength = 10485760 };
        private string _apiKey = "";
        private string _projectId = "";
        private string _idToken = "";
        private string _refreshToken = "";
        private DateTime _tokenExpiresAt = DateTime.MinValue;

        public bool IsSignedIn { get { return !string.IsNullOrEmpty(_idToken); } }
        public string SignedInEmail { get; private set; }

        public void Configure(string apiKey, string projectId)
        {
            _apiKey = (apiKey ?? "").Trim();
            _projectId = (projectId ?? "").Trim();
        }

        public void SignOut()
        {
            _idToken = "";
            _refreshToken = "";
            _tokenExpiresAt = DateTime.MinValue;
            SignedInEmail = "";
        }

        public static string NormalizeMalaysiaPhone(string raw)
        {
            var sb = new StringBuilder();
            if (!string.IsNullOrEmpty(raw))
            {
                foreach (char c in raw)
                    if (char.IsDigit(c)) sb.Append(c);
            }
            string d = sb.ToString();
            if (string.IsNullOrEmpty(d)) return "";
            if (d.StartsWith("600")) return "60" + d.Substring(3);
            if (d.StartsWith("60")) return d;
            if (d.StartsWith("0")) return "60" + d.Substring(1);
            if (d.StartsWith("1")) return "60" + d;
            return d;
        }

        public void SignInWithPhone(string rawPhone, string password)
        {
            if (string.IsNullOrEmpty(_apiKey) || string.IsNullOrEmpty(_projectId))
                throw new Exception("请先填写 Firebase API Key 和 Project ID。");

            string normalized = NormalizeMalaysiaPhone(rawPhone);
            if (!normalized.StartsWith("601") || normalized.Length < 11 || normalized.Length > 12)
                throw new Exception("请输入有效的马来西亚手机号（如 0121234567）。");

            string internalAccount = normalized + "@parent.smkap.local";
            string url = "https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=" + Uri.EscapeDataString(_apiKey);
            string body = _json.Serialize(new Dictionary<string, object>
            {
                { "email", internalAccount },
                { "password", password },
                { "returnSecureToken", true }
            });

            string resp = HttpPostJson(url, body, null);
            var map = _json.Deserialize<Dictionary<string, object>>(resp);
            _idToken = GetStr(map, "idToken");
            _refreshToken = GetStr(map, "refreshToken");
            int expSec = 3600;
            int.TryParse(GetStr(map, "expiresIn"), out expSec);
            _tokenExpiresAt = DateTime.UtcNow.AddSeconds(Math.Max(60, expSec - 120));
            SignedInEmail = normalized;
        }

        private void EnsureFreshToken()
        {
            if (string.IsNullOrEmpty(_idToken))
                throw new Exception("请先登录员工账号。");

            if (DateTime.UtcNow < _tokenExpiresAt || string.IsNullOrEmpty(_refreshToken))
                return;

            string url = "https://securetoken.googleapis.com/v1/token?key=" + Uri.EscapeDataString(_apiKey);
            string body = _json.Serialize(new Dictionary<string, object>
            {
                { "grant_type", "refresh_token" },
                { "refresh_token", _refreshToken }
            });
            string resp = HttpPostJson(url, body, null);
            var map = _json.Deserialize<Dictionary<string, object>>(resp);
            _idToken = GetStr(map, "id_token");
            _refreshToken = GetStr(map, "refresh_token");
            int expSec = 3600;
            int.TryParse(GetStr(map, "expires_in"), out expSec);
            _tokenExpiresAt = DateTime.UtcNow.AddSeconds(Math.Max(60, expSec - 120));
        }

        /// <summary>
        /// Fetch ONLY active orders (status IN ["ready", "accepted"]) to minimize Firebase reads!
        /// </summary>
        public List<OrderModel> FetchPrintableOrders()
        {
            EnsureFreshToken();
            string url = string.Format(
                "https://firestore.googleapis.com/v1/projects/{0}/databases/(default)/documents:runQuery",
                Uri.EscapeDataString(_projectId)
            );

            var queryPayload = new Dictionary<string, object>
            {
                {
                    "structuredQuery", new Dictionary<string, object>
                    {
                        { "from", new object[] { new Dictionary<string, object> { { "collectionId", "orders" } } } },
                        {
                            "where", new Dictionary<string, object>
                            {
                                {
                                    "fieldFilter", new Dictionary<string, object>
                                    {
                                        { "field", new Dictionary<string, object> { { "fieldPath", "status" } } },
                                        { "op", "IN" },
                                        {
                                            "value", new Dictionary<string, object>
                                            {
                                                {
                                                    "arrayValue", new Dictionary<string, object>
                                                    {
                                                        {
                                                            "values", new object[]
                                                            {
                                                                new Dictionary<string, object> { { "stringValue", "ready" } },
                                                                new Dictionary<string, object> { { "stringValue", "accepted" } }
                                                            }
                                                        }
                                                    }
                                                }
                                            }
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            };

            string resp = HttpPostJson(url, _json.Serialize(queryPayload), _idToken);
            var rows = _json.Deserialize<object[]>(resp);
            var list = new List<OrderModel>();

            if (rows != null)
            {
                foreach (var rowObj in rows)
                {
                    var row = rowObj as Dictionary<string, object>;
                    if (row == null || !row.ContainsKey("document")) continue;
                    var doc = row["document"] as Dictionary<string, object>;
                    if (doc == null || !doc.ContainsKey("fields")) continue;
                    var fields = doc["fields"] as Dictionary<string, object>;
                    var order = ParseFirestoreOrder(fields, GetStr(doc, "name"));
                    if (order != null) list.Add(order);
                }
            }

            list.Sort((a, b) => a.queueNumber.CompareTo(b.queueNumber));
            return list;
        }

        public void MarkLabelPrinted(string orderId, bool printed)
        {
            EnsureFreshToken();
            long nowMs = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();
            string url = string.Format(
                "https://firestore.googleapis.com/v1/projects/{0}/databases/(default)/documents/orders/{1}?updateMask.fieldPaths=labelPrinted&updateMask.fieldPaths=labelPrintedAt&updateMask.fieldPaths=updatedAt",
                Uri.EscapeDataString(_projectId),
                Uri.EscapeDataString(orderId)
            );

            var payload = new Dictionary<string, object>
            {
                {
                    "fields", new Dictionary<string, object>
                    {
                        { "labelPrinted", new Dictionary<string, object> { { "booleanValue", printed } } },
                        { "labelPrintedAt", new Dictionary<string, object> { { "integerValue", (printed ? nowMs : 0).ToString() } } },
                        { "updatedAt", new Dictionary<string, object> { { "integerValue", nowMs.ToString() } } }
                    }
                }
            };

            HttpPatchJson(url, _json.Serialize(payload), _idToken);
        }

        private static OrderModel ParseFirestoreOrder(Dictionary<string, object> f, string fullDocName)
        {
            if (f == null) return null;
            string docId = "";
            if (!string.IsNullOrEmpty(fullDocName))
            {
                int slash = fullDocName.LastIndexOf('/');
                docId = slash >= 0 ? fullDocName.Substring(slash + 1) : fullDocName;
            }

            var o = new OrderModel
            {
                id = FsStr(f, "id", docId),
                queueNumber = (int)FsLong(f, "queueNumber"),
                queueCode = FsStr(f, "queueCode", ""),
                parentName = FsStr(f, "parentName", ""),
                parentPhone = FsStr(f, "parentPhone", ""),
                status = FsStr(f, "status", "pending"),
                totalOrdered = FsDouble(f, "totalOrdered"),
                totalPacked = FsDouble(f, "totalPacked"),
                hasAdjustments = FsBool(f, "hasAdjustments"),
                labelPrinted = FsBool(f, "labelPrinted"),
                labelPrintedAt = FsLong(f, "labelPrintedAt"),
                acceptedBy = FsStr(f, "acceptedBy", "")
            };
            if (string.IsNullOrEmpty(o.queueCode))
                o.queueCode = "#" + o.queueNumber.ToString("D3");

            foreach (var pMap in FsArrayOfMaps(f, "parcels"))
            {
                var p = new ParcelModel
                {
                    id = FsStr(pMap, "id", ""),
                    childName = FsStr(pMap, "childName", ""),
                    className = FsStr(pMap, "className", ""),
                    formLevel = FsStr(pMap, "formLevel", "")
                };
                foreach (var itMap in FsArrayOfMaps(pMap, "items"))
                {
                    p.items.Add(new LineItemModel
                    {
                        skuId = FsStr(itMap, "skuId", ""),
                        nameMs = FsStr(itMap, "nameMs", ""),
                        nameZh = FsStr(itMap, "nameZh", ""),
                        unitPrice = FsDouble(itMap, "unitPrice"),
                        orderedQty = (int)FsLong(itMap, "orderedQty"),
                        packedQty = (int)FsLong(itMap, "packedQty"),
                        reason = FsStr(itMap, "reason", "")
                    });
                }
                o.parcels.Add(p);
            }
            return o;
        }

        private static string GetStr(Dictionary<string, object> d, string key)
        {
            if (d == null || !d.ContainsKey(key) || d[key] == null) return "";
            return d[key].ToString();
        }

        private static string FsStr(Dictionary<string, object> fields, string key, string fallback)
        {
            if (!fields.ContainsKey(key)) return fallback;
            var v = fields[key] as Dictionary<string, object>;
            if (v != null && v.ContainsKey("stringValue") && v["stringValue"] != null)
                return v["stringValue"].ToString();
            return fallback;
        }

        private static bool FsBool(Dictionary<string, object> fields, string key)
        {
            if (!fields.ContainsKey(key)) return false;
            var v = fields[key] as Dictionary<string, object>;
            if (v != null && v.ContainsKey("booleanValue") && v["booleanValue"] != null)
                return Convert.ToBoolean(v["booleanValue"]);
            return false;
        }

        private static long FsLong(Dictionary<string, object> fields, string key)
        {
            if (!fields.ContainsKey(key)) return 0;
            var v = fields[key] as Dictionary<string, object>;
            if (v == null) return 0;
            if (v.ContainsKey("integerValue") && v["integerValue"] != null)
            {
                long r;
                if (long.TryParse(v["integerValue"].ToString(), out r)) return r;
            }
            if (v.ContainsKey("doubleValue") && v["doubleValue"] != null)
                return Convert.ToInt64(v["doubleValue"]);
            return 0;
        }

        private static double FsDouble(Dictionary<string, object> fields, string key)
        {
            if (!fields.ContainsKey(key)) return 0;
            var v = fields[key] as Dictionary<string, object>;
            if (v == null) return 0;
            if (v.ContainsKey("doubleValue") && v["doubleValue"] != null)
                return Convert.ToDouble(v["doubleValue"]);
            if (v.ContainsKey("integerValue") && v["integerValue"] != null)
                return Convert.ToDouble(v["integerValue"]);
            return 0;
        }

        private static List<Dictionary<string, object>> FsArrayOfMaps(Dictionary<string, object> fields, string key)
        {
            var result = new List<Dictionary<string, object>>();
            if (!fields.ContainsKey(key)) return result;
            var v = fields[key] as Dictionary<string, object>;
            if (v == null || !v.ContainsKey("arrayValue")) return result;
            var av = v["arrayValue"] as Dictionary<string, object>;
            if (av == null || !av.ContainsKey("values")) return result;
            var vals = av["values"] as ArrayList;
            if (vals == null)
            {
                var arr = av["values"] as object[];
                if (arr != null)
                {
                    foreach (var item in arr) AddMapFromFsValue(item, result);
                }
                return result;
            }
            foreach (var item in vals) AddMapFromFsValue(item, result);
            return result;
        }

        private static void AddMapFromFsValue(object item, List<Dictionary<string, object>> dest)
        {
            var d = item as Dictionary<string, object>;
            if (d == null || !d.ContainsKey("mapValue")) return;
            var mv = d["mapValue"] as Dictionary<string, object>;
            if (mv == null || !mv.ContainsKey("fields")) return;
            var f = mv["fields"] as Dictionary<string, object>;
            if (f != null) dest.Add(f);
        }

        private static string HttpPostJson(string url, string jsonBody, string bearerToken)
        {
            return SendJson("POST", url, jsonBody, bearerToken);
        }

        private static string HttpPatchJson(string url, string jsonBody, string bearerToken)
        {
            return SendJson("PATCH", url, jsonBody, bearerToken);
        }

        private static string SendJson(string method, string url, string jsonBody, string bearerToken)
        {
            var req = (HttpWebRequest)WebRequest.Create(url);
            req.Method = method;
            req.ContentType = "application/json; charset=utf-8";
            req.Timeout = 15000;
            if (!string.IsNullOrEmpty(bearerToken))
            {
                req.Headers.Add("Authorization", "Bearer " + bearerToken);
            }
            byte[] bytes = Encoding.UTF8.GetBytes(jsonBody);
            req.ContentLength = bytes.Length;
            using (var s = req.GetRequestStream())
            {
                s.Write(bytes, 0, bytes.Length);
            }
            try
            {
                using (var resp = (HttpWebResponse)req.GetResponse())
                using (var sr = new StreamReader(resp.GetResponseStream(), Encoding.UTF8))
                {
                    return sr.ReadToEnd();
                }
            }
            catch (WebException wex)
            {
                string detail = wex.Message;
                if (wex.Response != null)
                {
                    using (var sr = new StreamReader(wex.Response.GetResponseStream(), Encoding.UTF8))
                    {
                        detail = sr.ReadToEnd();
                    }
                }
                throw new Exception("Firebase 请求失败: " + detail);
            }
        }
    }

    /// <summary>
    /// Crisp 80mm Direct Thermal POS Printer Engine using Windows GDI+ PrintDocument.
    /// Supports Chinese + Malay + Bold Boxed Queue Codes on ANY USB POS printer driver,
    /// with 1 child bag per page to trigger auto-cutter automatically!
    /// </summary>
    public class ThermalPrinter80mm
    {
        public static void PrintOrder(OrderModel order, string printerName, string koperasiName)
        {
            if (order == null || order.parcels.Count == 0) return;

            int currentBagIndex = 0;
            using (var doc = new PrintDocument())
            {
                if (!string.IsNullOrEmpty(printerName))
                {
                    doc.PrinterSettings.PrinterName = printerName;
                }
                doc.DocumentName = "SMKAP " + order.queueCode;
                // Silent printing — no dialog popup!
                doc.PrintController = new StandardPrintController();

                // Printable 72.5mm width inside 80mm roll (285 hundredths of an inch)
                doc.DefaultPageSettings.Margins = new Margins(6, 6, 8, 12);
                doc.DefaultPageSettings.PaperSize = new PaperSize("Thermal80mm", 295, 1100);

                doc.PrintPage += (sender, e) =>
                {
                    var parcel = order.parcels[currentBagIndex];
                    DrawBagSlip(e.Graphics, order, parcel, currentBagIndex + 1, order.parcels.Count, koperasiName);
                    currentBagIndex++;
                    e.HasMorePages = (currentBagIndex < order.parcels.Count);
                };

                doc.Print();
            }
        }

        private static void DrawBagSlip(Graphics g, OrderModel order, ParcelModel parcel, int bagNo, int totalBags, string koperasiName)
        {
            float left = 4f;
            float width = 274f; // ~70mm crisp safe printable zone on 80mm roll
            float y = 4f;

            using (var fHeader = new Font("Microsoft YaHei", 9.5f, FontStyle.Bold))
            using (var fSub = new Font("Microsoft YaHei", 7.5f, FontStyle.Regular))
            using (var fQueue = new Font("Arial Black", 19f, FontStyle.Bold))
            using (var fBag = new Font("Microsoft YaHei", 11f, FontStyle.Bold))
            using (var fInfo = new Font("Microsoft YaHei", 8.5f, FontStyle.Bold))
            using (var fItem = new Font("Microsoft YaHei", 7.8f, FontStyle.Regular))
            using (var fItemBold = new Font("Microsoft YaHei", 7.8f, FontStyle.Bold))
            using (var fTotal = new Font("Arial Black", 14f, FontStyle.Bold))
            using (var penSolid = new Pen(Color.Black, 1.8f))
            using (var penDash = new Pen(Color.Black, 0.8f) { DashStyle = System.Drawing.Drawing2D.DashStyle.Dash })
            {
                var centerFmt = new StringFormat { Alignment = StringAlignment.Center };
                var rightFmt = new StringFormat { Alignment = StringAlignment.Far };

                // Header
                g.DrawString(koperasiName, fHeader, Brushes.Black, new RectangleF(left, y, width, 20), centerFmt);
                y += 17;
                g.DrawString("RESIT & LABEL BUNGKUSAN / 包裹明细单", fSub, Brushes.Black, new RectangleF(left, y, width, 16), centerFmt);
                y += 16;
                g.DrawLine(penDash, left, y, left + width, y);
                y += 6;

                // Giant Queue Number + Bag X/N Box
                var boxRect = new RectangleF(left, y, width, 38);
                g.DrawRectangle(penSolid, boxRect.X, boxRect.Y, boxRect.Width, boxRect.Height);
                g.DrawString(order.queueCode, fQueue, Brushes.Black, left + 6, y + 3);
                g.DrawString(string.Format("BEG {0} / {1}", bagNo, totalBags), fBag, Brushes.Black, new RectangleF(left, y + 9, width - 8, 24), rightFmt);
                y += 44;

                // Child & Parent Info
                g.DrawString("Anak / 姓名: " + parcel.childName, fInfo, Brushes.Black, new RectangleF(left, y, width, 18));
                y += 16;
                string lvl = parcel.formLevel + (string.IsNullOrEmpty(parcel.className) ? "" : " · " + parcel.className);
                g.DrawString("Tingkatan: " + lvl, fSub, Brushes.Black, new RectangleF(left, y, width, 15));
                y += 14;
                g.DrawString("Ibu Bapa: " + order.parentName + " (" + FormatLocalPhone(order.parentPhone) + ")", fSub, Brushes.Black, new RectangleF(left, y, width, 16));
                y += 16;
                g.DrawLine(penDash, left, y, left + width, y);
                y += 5;

                // Table header
                g.DrawString("Item / 书目", fItemBold, Brushes.Black, left, y);
                g.DrawString("Qty", fItemBold, Brushes.Black, new RectangleF(left + 172, y, 36, 15), rightFmt);
                g.DrawString("RM", fItemBold, Brushes.Black, new RectangleF(left + 210, y, 64, 15), rightFmt);
                y += 15;
                g.DrawLine(Pens.Black, left, y, left + width, y);
                y += 4;

                double bagSub = 0;
                foreach (var it in parcel.items)
                {
                    double lineAmt = it.unitPrice * it.packedQty;
                    bagSub += lineAmt;

                    string title = string.Format("[{0}] {1}", it.skuId, string.IsNullOrEmpty(it.nameZh) ? it.nameMs : it.nameZh);
                    var titleRect = new RectangleF(left, y, 174, 30);
                    SizeF measured = g.MeasureString(title, fItem, 174);
                    g.DrawString(title, fItem, Brushes.Black, titleRect);
                    g.DrawString(it.packedQty.ToString(), fItemBold, Brushes.Black, new RectangleF(left + 172, y, 36, 16), rightFmt);
                    g.DrawString(lineAmt.ToString("0.00"), fItem, Brushes.Black, new RectangleF(left + 210, y, 64, 16), rightFmt);
                    y += Math.Max(15, measured.Height + 1);

                    if (!string.IsNullOrEmpty(it.nameMs) && !string.IsNullOrEmpty(it.nameZh))
                    {
                        g.DrawString("  " + it.nameMs, fSub, Brushes.Black, new RectangleF(left, y, 210, 14));
                        y += 12;
                    }

                    if (it.packedQty != it.orderedQty)
                    {
                        string reasonStr = it.reason == "out_of_stock" ? "缺货/Tiada Stok"
                            : it.reason == "quota_limit" ? "数量分配/Had"
                            : it.reason == "customer_request" ? "客户改数" : "已调整";
                        string adjLine = string.Format("  * 原订 {0} → 实包 {1} [{2}]", it.orderedQty, it.packedQty, reasonStr);
                        g.DrawString(adjLine, fItemBold, Brushes.Black, new RectangleF(left, y, width, 15));
                        y += 14;
                    }
                }

                y += 3;
                g.DrawLine(penDash, left, y, left + width, y);
                y += 5;

                // Bag Subtotal
                g.DrawString(string.Format("Sub-jumlah Beg {0} / 本包小计:", bagNo), fItemBold, Brushes.Black, left, y);
                g.DrawString("RM " + bagSub.ToString("0.00"), fItemBold, Brushes.Black, new RectangleF(left, y, width, 16), rightFmt);
                y += 20;

                // Grand Order Total Box (for POS cashier entry)
                var totRect = new RectangleF(left, y, width, 44);
                g.DrawRectangle(penSolid, totRect.X, totRect.Y, totRect.Width, totRect.Height);
                g.DrawString(string.Format("JUMLAH ORDER ({0} BEG) / 整单实付总价", totalBags), fItemBold, Brushes.Black, new RectangleF(left, y + 4, width, 15), centerFmt);
                g.DrawString("RM " + order.totalPacked.ToString("0.00"), fTotal, Brushes.Black, new RectangleF(left, y + 18, width, 24), centerFmt);
                y += 50;

                // Footer
                g.DrawString("* POS收银请敲整单总价 · Sila simpan resit", fSub, Brushes.Black, new RectangleF(left, y, width, 14), centerFmt);
                y += 13;
                string ts = DateTime.Now.ToString("yyyy-MM-dd HH:mm") + (string.IsNullOrEmpty(order.acceptedBy) ? "" : " · " + order.acceptedBy);
                g.DrawString(ts, fSub, Brushes.Black, new RectangleF(left, y, width, 14), centerFmt);
            }
        }

        private static string FormatLocalPhone(string phone)
        {
            if (string.IsNullOrEmpty(phone)) return "";
            if (phone.StartsWith("60")) return "0" + phone.Substring(2);
            return phone;
        }
    }

    public class MainForm : Form
    {
        private readonly string _configPath = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "print-config.json");
        private readonly JavaScriptSerializer _json = new JavaScriptSerializer();
        private readonly FirebaseRestClient _fb = new FirebaseRestClient();
        private PrintConfig _config = new PrintConfig();

        private List<OrderModel> _allOrders = new List<OrderModel>();
        private List<OrderModel> _filteredOrders = new List<OrderModel>();
        private bool _demoMode = false;

        // Top controls
        private ComboBox _cbPrinters;
        private Button _btnTestPrint;
        private Button _btnConfig;
        private Label _lblConnStatus;

        // Filter & Action controls
        private ComboBox _cbFilter;
        private TextBox _txtSearch;
        private Button _btnRefresh;
        private CheckBox _chkAutoRefresh;
        private Button _btnPrintSelected;
        private Button _btnPrintAllPending;
        private Button _btnDemoLoad;

        // Main Split
        private DataGridView _grid;
        private TextBox _txtPreview;
        private Label _lblStatusBar;
        private Timer _autoTimer;

        public MainForm()
        {
            Text = "SMK Air Putih 贩卖部 — 80mm 包裹小票打印站 (Print Station)";
            Width = 1080;
            Height = 700;
            StartPosition = FormStartPosition.CenterScreen;
            Font = new Font("Microsoft YaHei", 9f);
            BackColor = Color.FromArgb(246, 248, 250);

            LoadConfig();
            BuildUi();
            PopulatePrinters();

            _autoTimer = new Timer();
            _autoTimer.Interval = 15000;
            _autoTimer.Tick += async (s, e) =>
            {
                if (_fb.IsSignedIn) await RefreshOrdersAsync(silent: true);
            };

            Shown += (s, e) =>
            {
                if (string.IsNullOrEmpty(_config.firebaseApiKey) || string.IsNullOrEmpty(_config.firebaseProjectId))
                {
                    SetStatus("尚未配置 Firebase：点击右上角「配置并登录 Firebase」，或点「加载测试单」直接测试 80mm POS 打印机！");
                }
                else
                {
                    OpenLoginDialog();
                }
            };
        }

        private void BuildUi()
        {
            // Header bar
            var pnlTop = new Panel { Dock = DockStyle.Top, Height = 58, BackColor = Color.FromArgb(15, 76, 92), Padding = new Padding(12, 10, 12, 10) };
            var lblTitle = new Label
            {
                Text = "🖨️ SMK Air Putih 80mm 贴包小票打印站",
                ForeColor = Color.White,
                Font = new Font("Microsoft YaHei", 12f, FontStyle.Bold),
                AutoSize = true,
                Location = new Point(14, 15)
            };

            var lblPrn = new Label { Text = "POS 打印机:", ForeColor = Color.FromArgb(204, 251, 241), AutoSize = true, Location = new Point(365, 19) };
            _cbPrinters = new ComboBox { DropDownStyle = ComboBoxStyle.DropDownList, Width = 230, Location = new Point(445, 16) };
            _cbPrinters.SelectedIndexChanged += (s, e) =>
            {
                _config.printerName = _cbPrinters.SelectedItem != null ? _cbPrinters.SelectedItem.ToString() : "";
                SaveConfig();
            };

            _btnTestPrint = new Button
            {
                Text = "测试打 80mm",
                BackColor = Color.FromArgb(13, 148, 136),
                ForeColor = Color.White,
                FlatStyle = FlatStyle.Flat,
                Width = 105,
                Height = 32,
                Location = new Point(688, 12)
            };
            _btnTestPrint.FlatAppearance.BorderSize = 0;
            _btnTestPrint.Click += (s, e) => RunTestPrint();

            _btnConfig = new Button
            {
                Text = "🔑 Firebase 登录/设置",
                BackColor = Color.White,
                ForeColor = Color.FromArgb(15, 76, 92),
                FlatStyle = FlatStyle.Flat,
                Width = 155,
                Height = 32,
                Location = new Point(803, 12)
            };
            _btnConfig.FlatAppearance.BorderSize = 0;
            _btnConfig.Click += (s, e) => OpenLoginDialog();

            _lblConnStatus = new Label
            {
                Text = "未连接",
                ForeColor = Color.FromArgb(254, 240, 138),
                Font = new Font("Microsoft YaHei", 8.5f, FontStyle.Bold),
                AutoSize = true,
                Location = new Point(968, 19)
            };

            pnlTop.Controls.AddRange(new Control[] { lblTitle, lblPrn, _cbPrinters, _btnTestPrint, _btnConfig, _lblConnStatus });

            // Action toolbar
            var pnlBar = new Panel { Dock = DockStyle.Top, Height = 56, BackColor = Color.White, Padding = new Padding(12, 10, 12, 10) };

            _cbFilter = new ComboBox { DropDownStyle = ComboBoxStyle.DropDownList, Width = 195, Location = new Point(12, 15) };
            _cbFilter.Items.AddRange(new object[]
            {
                "Ready · 待打印 (默认)",
                "Accepted · 打包中待打印",
                "Ready + Accepted 全部待打印",
                "已打印 (补打用)",
                "全部活跃订单"
            });
            _cbFilter.SelectedIndex = 0;
            _cbFilter.SelectedIndexChanged += (s, e) => ApplyFilter();

            _txtSearch = new TextBox { Width = 145, Location = new Point(216, 15) };
            var tip = new ToolTip();
            tip.SetToolTip(_txtSearch, "输入编号(如 002)或家长姓名搜索");
            _txtSearch.TextChanged += (s, e) => ApplyFilter();

            _btnRefresh = new Button
            {
                Text = "🔄 刷新待打印",
                BackColor = Color.FromArgb(15, 76, 92),
                ForeColor = Color.White,
                Font = new Font("Microsoft YaHei", 9f, FontStyle.Bold),
                FlatStyle = FlatStyle.Flat,
                Width = 122,
                Height = 34,
                Location = new Point(372, 11)
            };
            _btnRefresh.FlatAppearance.BorderSize = 0;
            _btnRefresh.Click += async (s, e) => await RefreshOrdersAsync(silent: false);

            _chkAutoRefresh = new CheckBox { Text = "15秒自动刷", AutoSize = true, Location = new Point(504, 18) };
            _chkAutoRefresh.CheckedChanged += (s, e) => { _autoTimer.Enabled = _chkAutoRefresh.Checked; };

            _btnPrintSelected = new Button
            {
                Text = "🖨️ 打印选中订单",
                BackColor = Color.FromArgb(5, 150, 105),
                ForeColor = Color.White,
                Font = new Font("Microsoft YaHei", 9f, FontStyle.Bold),
                FlatStyle = FlatStyle.Flat,
                Width = 132,
                Height = 34,
                Location = new Point(602, 11)
            };
            _btnPrintSelected.FlatAppearance.BorderSize = 0;
            _btnPrintSelected.Click += async (s, e) => await PrintSelectedOrderAsync();

            _btnPrintAllPending = new Button
            {
                Text = "⚡ 批量打印全部待打印",
                BackColor = Color.FromArgb(217, 119, 6),
                ForeColor = Color.White,
                Font = new Font("Microsoft YaHei", 9f, FontStyle.Bold),
                FlatStyle = FlatStyle.Flat,
                Width = 165,
                Height = 34,
                Location = new Point(744, 11)
            };
            _btnPrintAllPending.FlatAppearance.BorderSize = 0;
            _btnPrintAllPending.Click += async (s, e) => await PrintAllFilteredAsync();

            _btnDemoLoad = new Button
            {
                Text = "🧪 测试演示单",
                BackColor = Color.FromArgb(241, 245, 249),
                ForeColor = Color.FromArgb(30, 41, 59),
                FlatStyle = FlatStyle.Flat,
                Width = 115,
                Height = 34,
                Location = new Point(920, 11)
            };
            _btnDemoLoad.Click += (s, e) => LoadDemoOrders();

            pnlBar.Controls.AddRange(new Control[]
            {
                _cbFilter, _txtSearch, _btnRefresh, _chkAutoRefresh, _btnPrintSelected, _btnPrintAllPending, _btnDemoLoad
            });

            // Split container: Left = Order Grid, Right = 80mm Receipt Preview
            var split = new SplitContainer
            {
                Dock = DockStyle.Fill,
                SplitterDistance = 670,
                Padding = new Padding(10)
            };

            _grid = new DataGridView
            {
                Dock = DockStyle.Fill,
                ReadOnly = true,
                AllowUserToAddRows = false,
                AllowUserToDeleteRows = false,
                SelectionMode = DataGridViewSelectionMode.FullRowSelect,
                MultiSelect = false,
                RowHeadersVisible = false,
                AutoSizeColumnsMode = DataGridViewAutoSizeColumnsMode.Fill,
                BackgroundColor = Color.White,
                BorderStyle = BorderStyle.FixedSingle,
                RowTemplate = { Height = 34 }
            };
            _grid.Columns.Add("Queue", "提取号");
            _grid.Columns.Add("Status", "打包状态");
            _grid.Columns.Add("Printed", "打印状态");
            _grid.Columns.Add("Bags", "包数");
            _grid.Columns.Add("Parent", "家长姓名");
            _grid.Columns.Add("Total", "实付总额");
            _grid.Columns.Add("Kids", "孩子包裹");
            _grid.Columns[0].FillWeight = 62;
            _grid.Columns[1].FillWeight = 78;
            _grid.Columns[2].FillWeight = 72;
            _grid.Columns[3].FillWeight = 48;
            _grid.Columns[4].FillWeight = 110;
            _grid.Columns[5].FillWeight = 82;
            _grid.Columns[6].FillWeight = 160;
            _grid.SelectionChanged += (s, e) => UpdatePreview();

            var pnlPreview = new Panel { Dock = DockStyle.Fill, Padding = new Padding(6, 0, 0, 0) };
            var lblPrevTitle = new Label
            {
                Text = "📄 80mm 小票内容预览（一孩一单自动切纸）",
                Dock = DockStyle.Top,
                Height = 26,
                Font = new Font("Microsoft YaHei", 9f, FontStyle.Bold),
                ForeColor = Color.FromArgb(15, 76, 92)
            };
            _txtPreview = new TextBox
            {
                Dock = DockStyle.Fill,
                Multiline = true,
                ReadOnly = true,
                ScrollBars = ScrollBars.Vertical,
                Font = new Font("Consolas", 9.5f),
                BackColor = Color.FromArgb(255, 253, 245)
            };
            pnlPreview.Controls.Add(_txtPreview);
            pnlPreview.Controls.Add(lblPrevTitle);

            split.Panel1.Controls.Add(_grid);
            split.Panel2.Controls.Add(pnlPreview);

            // Bottom status bar
            _lblStatusBar = new Label
            {
                Dock = DockStyle.Bottom,
                Height = 30,
                BackColor = Color.FromArgb(226, 232, 240),
                ForeColor = Color.FromArgb(15, 23, 42),
                TextAlign = ContentAlignment.MiddleLeft,
                Padding = new Padding(12, 0, 12, 0),
                Text = "就绪"
            };

            Controls.Add(split);
            Controls.Add(pnlBar);
            Controls.Add(pnlTop);
            Controls.Add(_lblStatusBar);
        }

        private void PopulatePrinters()
        {
            _cbPrinters.Items.Clear();
            string defaultPrn = new PrinterSettings().PrinterName;
            int selectIdx = -1;
            foreach (string prn in PrinterSettings.InstalledPrinters)
            {
                int idx = _cbPrinters.Items.Add(prn);
                if (!string.IsNullOrEmpty(_config.printerName) && prn == _config.printerName)
                    selectIdx = idx;
                else if (selectIdx == -1 && prn == defaultPrn)
                    selectIdx = idx;
            }
            if (selectIdx >= 0) _cbPrinters.SelectedIndex = selectIdx;
            else if (_cbPrinters.Items.Count > 0) _cbPrinters.SelectedIndex = 0;
        }

        private void LoadConfig()
        {
            try
            {
                if (File.Exists(_configPath))
                {
                    string txt = File.ReadAllText(_configPath, Encoding.UTF8);
                    var loaded = _json.Deserialize<PrintConfig>(txt);
                    if (loaded != null) _config = loaded;
                }
            }
            catch { }
        }

        private void SaveConfig()
        {
            try
            {
                File.WriteAllText(_configPath, _json.Serialize(_config), Encoding.UTF8);
            }
            catch { }
        }

        private void OpenLoginDialog()
        {
            using (var dlg = new Form
            {
                Text = "连接 Firebase 并登录员工账号",
                Width = 460,
                Height = 340,
                StartPosition = FormStartPosition.CenterParent,
                FormBorderStyle = FormBorderStyle.FixedDialog,
                MaximizeBox = false,
                MinimizeBox = false,
                Font = new Font("Microsoft YaHei", 9f)
            })
            {
                var lbl1 = new Label { Text = "Firebase API Key:", Location = new Point(20, 20), AutoSize = true };
                var txtKey = new TextBox { Text = _config.firebaseApiKey, Location = new Point(20, 42), Width = 400 };
                var lbl2 = new Label { Text = "Firebase Project ID:", Location = new Point(20, 74), AutoSize = true };
                var txtProj = new TextBox { Text = _config.firebaseProjectId, Location = new Point(20, 96), Width = 400 };
                var lbl3 = new Label { Text = "员工/管理员手机号 (Phone No，仅数字):", Location = new Point(20, 128), AutoSize = true };
                var txtPhone = new TextBox { Text = _config.staffPhone, Location = new Point(20, 150), Width = 400 };
                var lbl4 = new Label { Text = "密码 (Password):", Location = new Point(20, 182), AutoSize = true };
                var txtPwd = new TextBox { UseSystemPasswordChar = true, Location = new Point(20, 204), Width = 400 };

                var btnOk = new Button
                {
                    Text = "保存配置并登录",
                    BackColor = Color.FromArgb(15, 76, 92),
                    ForeColor = Color.White,
                    FlatStyle = FlatStyle.Flat,
                    Width = 140,
                    Height = 36,
                    Location = new Point(280, 246)
                };
                var btnCancel = new Button { Text = "取消", Width = 85, Height = 36, Location = new Point(185, 246), DialogResult = DialogResult.Cancel };

                btnOk.Click += async (s, e) =>
                {
                    btnOk.Enabled = false;
                    btnOk.Text = "登录中...";
                    try
                    {
                        _config.firebaseApiKey = txtKey.Text.Trim();
                        _config.firebaseProjectId = txtProj.Text.Trim();
                        _config.staffPhone = FirebaseRestClient.NormalizeMalaysiaPhone(txtPhone.Text);
                        SaveConfig();

                        _fb.Configure(_config.firebaseApiKey, _config.firebaseProjectId);
                        string phone = _config.staffPhone;
                        string pwd = txtPwd.Text;
                        await Task.Run(() => _fb.SignInWithPhone(phone, pwd));

                        _demoMode = false;
                        _lblConnStatus.Text = "✅ 已连接";
                        _lblConnStatus.ForeColor = Color.FromArgb(167, 243, 208);
                        dlg.DialogResult = DialogResult.OK;
                        dlg.Close();
                    }
                    catch (Exception ex)
                    {
                        MessageBox.Show(ex.Message, "登录失败", MessageBoxButtons.OK, MessageBoxIcon.Error);
                        btnOk.Enabled = true;
                        btnOk.Text = "保存配置并登录";
                    }
                };

                dlg.Controls.AddRange(new Control[] { lbl1, txtKey, lbl2, txtProj, lbl3, txtPhone, lbl4, txtPwd, btnCancel, btnOk });
                dlg.AcceptButton = btnOk;
                if (dlg.ShowDialog(this) == DialogResult.OK)
                {
                    var _ = RefreshOrdersAsync(silent: false);
                }
            }
        }

        private async Task RefreshOrdersAsync(bool silent)
        {
            if (_demoMode)
            {
                ApplyFilter();
                if (!silent) SetStatus("演示模式已刷新（共 " + _filteredOrders.Count + " 单）。");
                return;
            }
            if (!_fb.IsSignedIn)
            {
                if (!silent) OpenLoginDialog();
                return;
            }

            try
            {
                _btnRefresh.Enabled = false;
                if (!silent) SetStatus("正在从 Firebase 拉取最新 Ready / Accepted 订单...");
                var fetched = await Task.Run(() => _fb.FetchPrintableOrders());
                _allOrders = fetched;
                ApplyFilter();
                int readyUnprinted = 0;
                foreach (var o in _allOrders)
                    if (o.status == "ready" && !o.labelPrinted) readyUnprinted++;
                SetStatus(string.Format("✅ {0} 已刷新：Ready 待打印 {1} 单，列表显示 {2} 单。",
                    DateTime.Now.ToString("HH:mm:ss"), readyUnprinted, _filteredOrders.Count));
            }
            catch (Exception ex)
            {
                SetStatus("❌ 刷新失败: " + ex.Message);
                if (!silent) MessageBox.Show(ex.Message, "刷新失败", MessageBoxButtons.OK, MessageBoxIcon.Warning);
            }
            finally
            {
                _btnRefresh.Enabled = true;
            }
        }

        private void ApplyFilter()
        {
            int mode = _cbFilter.SelectedIndex;
            string q = (_txtSearch.Text ?? "").Trim().ToLowerInvariant();
            _filteredOrders = new List<OrderModel>();

            foreach (var o in _allOrders)
            {
                bool matchMode = false;
                if (mode == 0) matchMode = (o.status == "ready" && !o.labelPrinted);
                else if (mode == 1) matchMode = (o.status == "accepted" && !o.labelPrinted);
                else if (mode == 2) matchMode = ((o.status == "ready" || o.status == "accepted") && !o.labelPrinted);
                else if (mode == 3) matchMode = o.labelPrinted;
                else matchMode = true;

                if (!matchMode) continue;

                if (!string.IsNullOrEmpty(q))
                {
                    bool hit = o.queueCode.ToLowerInvariant().Contains(q)
                        || o.queueNumber.ToString() == q
                        || o.parentName.ToLowerInvariant().Contains(q)
                        || o.parentPhone.Contains(q)
                        || o.ChildrenSummary().ToLowerInvariant().Contains(q);
                    if (!hit) continue;
                }
                _filteredOrders.Add(o);
            }

            _grid.Rows.Clear();
            foreach (var o in _filteredOrders)
            {
                int rowIdx = _grid.Rows.Add(
                    o.queueCode,
                    o.status.ToUpperInvariant(),
                    o.labelPrinted ? "✅ 已打印" : "🖨️ 待打印",
                    o.parcels.Count + " 包",
                    o.parentName,
                    "RM " + o.totalPacked.ToString("0.00"),
                    o.ChildrenSummary()
                );
                if (!o.labelPrinted && o.status == "ready")
                {
                    _grid.Rows[rowIdx].DefaultCellStyle.BackColor = Color.FromArgb(236, 253, 245);
                    _grid.Rows[rowIdx].DefaultCellStyle.Font = new Font("Microsoft YaHei", 9f, FontStyle.Bold);
                }
            }
            UpdatePreview();
        }

        private OrderModel GetSelectedOrder()
        {
            if (_grid.SelectedRows.Count == 0) return null;
            int idx = _grid.SelectedRows[0].Index;
            if (idx < 0 || idx >= _filteredOrders.Count) return null;
            return _filteredOrders[idx];
        }

        private void UpdatePreview()
        {
            var o = GetSelectedOrder();
            if (o == null)
            {
                _txtPreview.Text = "请在左侧点选任意订单，查看 80mm 小票打印明细。";
                return;
            }
            var sb = new StringBuilder();
            for (int i = 0; i < o.parcels.Count; i++)
            {
                var p = o.parcels[i];
                double sub = 0;
                sb.AppendLine("====================================");
                sb.AppendLine("   " + _config.koperasiName);
                sb.AppendLine(string.Format("   [ {0} ]    BEG {1} / {2}", o.queueCode, i + 1, o.parcels.Count));
                sb.AppendLine("------------------------------------");
                sb.AppendLine("Anak/姓名 : " + p.childName);
                sb.AppendLine("Tingkatan : " + p.formLevel + (string.IsNullOrEmpty(p.className) ? "" : " · " + p.className));
                sb.AppendLine("Ibu Bapa  : " + o.parentName);
                sb.AppendLine("------------------------------------");
                foreach (var it in p.items)
                {
                    double amt = it.unitPrice * it.packedQty;
                    sub += amt;
                    sb.AppendLine(string.Format("{0,2}x [{1}] {2}  RM {3:0.00}", it.packedQty, it.skuId, it.nameZh, amt));
                    if (it.packedQty != it.orderedQty)
                        sb.AppendLine(string.Format("    * 原订 {0} -> 实包 {1} ({2})", it.orderedQty, it.packedQty, it.reason));
                }
                sb.AppendLine("------------------------------------");
                sb.AppendLine(string.Format("本包小计: RM {0:0.00}", sub));
                sb.AppendLine(string.Format("整单实付 ({0} BEG): RM {1:0.00}", o.parcels.Count, o.totalPacked));
                sb.AppendLine("================ ✂ =================\r\n");
            }
            _txtPreview.Text = sb.ToString();
        }

        private async Task PrintSelectedOrderAsync()
        {
            var order = GetSelectedOrder();
            if (order == null)
            {
                MessageBox.Show("请先在左侧选择一笔订单。", "提示", MessageBoxButtons.OK, MessageBoxIcon.Information);
                return;
            }
            await PrintSingleOrderAndSyncAsync(order);
            ApplyFilter();
        }

        private async Task PrintAllFilteredAsync()
        {
            var targets = new List<OrderModel>();
            foreach (var o in _filteredOrders)
            {
                if (!o.labelPrinted) targets.Add(o);
            }
            if (targets.Count == 0)
            {
                MessageBox.Show("当前筛选列表里没有待打印的订单。", "提示", MessageBoxButtons.OK, MessageBoxIcon.Information);
                return;
            }
            if (MessageBox.Show(
                string.Format("即将连续打印 {0} 笔订单的 80mm 包裹贴纸，确定开始？", targets.Count),
                "确认批量打印",
                MessageBoxButtons.YesNo,
                MessageBoxIcon.Question) != DialogResult.Yes)
            {
                return;
            }

            _btnPrintAllPending.Enabled = false;
            int done = 0;
            try
            {
                foreach (var o in targets)
                {
                    bool ok = await PrintSingleOrderAndSyncAsync(o);
                    if (ok) done++;
                }
                ApplyFilter();
                SetStatus(string.Format("✅ 批量打印完成：成功打印并标记 {0}/{1} 单！", done, targets.Count));
            }
            finally
            {
                _btnPrintAllPending.Enabled = true;
            }
        }

        private async Task<bool> PrintSingleOrderAndSyncAsync(OrderModel order)
        {
            string printer = _cbPrinters.SelectedItem != null ? _cbPrinters.SelectedItem.ToString() : "";
            try
            {
                SetStatus(string.Format("🖨️ 正在打印 {0} ({1} 包)...", order.queueCode, order.parcels.Count));
                ThermalPrinter80mm.PrintOrder(order, printer, _config.koperasiName);

                if (!_demoMode && _fb.IsSignedIn)
                {
                    await Task.Run(() => _fb.MarkLabelPrinted(order.id, true));
                }
                order.labelPrinted = true;
                order.labelPrintedAt = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();
                SetStatus(string.Format("✅ {0} 已打印并更新状态为「已打印」！", order.queueCode));
                return true;
            }
            catch (Exception ex)
            {
                SetStatus("❌ 打印失败 (" + order.queueCode + "): " + ex.Message);
                MessageBox.Show("打印失败: " + ex.Message, "错误", MessageBoxButtons.OK, MessageBoxIcon.Error);
                return false;
            }
        }

        private void RunTestPrint()
        {
            string printer = _cbPrinters.SelectedItem != null ? _cbPrinters.SelectedItem.ToString() : "";
            var sample = MakeSampleOrder();
            try
            {
                ThermalPrinter80mm.PrintOrder(sample, printer, _config.koperasiName);
                SetStatus("✅ 已发送 80mm 测试小票（2 包示例）至打印机：" + printer);
            }
            catch (Exception ex)
            {
                MessageBox.Show("测试打印失败: " + ex.Message, "错误", MessageBoxButtons.OK, MessageBoxIcon.Error);
            }
        }

        private void LoadDemoOrders()
        {
            _demoMode = true;
            _lblConnStatus.Text = "🧪 演示模式";
            _lblConnStatus.ForeColor = Color.FromArgb(253, 224, 71);
            _allOrders = new List<OrderModel> { MakeSampleOrder() };
            _cbFilter.SelectedIndex = 0;
            ApplyFilter();
            SetStatus("🧪 已加载演示 Ready 订单 #001（含 2 个孩子包裹），可直接选中点「打印选中订单」测试 80mm 热敏机！");
        }

        private static OrderModel MakeSampleOrder()
        {
            var o = new OrderModel
            {
                id = "demo_001",
                queueNumber = 1,
                queueCode = "#001",
                parentName = "Tan Ah Kow",
                parentPhone = "60123456789",
                status = "ready",
                totalOrdered = 84.10,
                totalPacked = 79.30,
                hasAdjustments = true,
                labelPrinted = false,
                acceptedBy = "Staf Koperasi"
            };
            var p1 = new ParcelModel { id = "b1", childName = "Tan Wei Ming", className = "1 Amanah", formLevel = "F1" };
            p1.items.Add(new LineItemModel { skuId = "BT01", nameMs = "Buku Garis Satu", nameZh = "单线练习簿", unitPrice = 1.20, orderedQty = 12, packedQty = 8, reason = "quota_limit" });
            p1.items.Add(new LineItemModel { skuId = "F1BM", nameMs = "Modul Aktiviti - Bahasa Melayu (T1)", nameZh = "中一 国文作业", unitPrice = 15.90, orderedQty = 1, packedQty = 1 });
            p1.items.Add(new LineItemModel { skuId = "F1PM", nameMs = "Modul Aktiviti - Pendidikan Moral (T1)", nameZh = "中一 道德作业", unitPrice = 11.90, orderedQty = 1, packedQty = 1 });
            p1.items.Add(new LineItemModel { skuId = "F1BC", nameMs = "Modul Aktiviti - Bahasa Cina (T1)", nameZh = "中一 华文作业", unitPrice = 10.60, orderedQty = 1, packedQty = 1 });

            var p2 = new ParcelModel { id = "b2", childName = "Tan Mei Ling", className = "4SM", formLevel = "F4" };
            p2.items.Add(new LineItemModel { skuId = "BT03", nameMs = "Buku Panjang Lestari Madani", nameZh = "长练习簿", unitPrice = 2.80, orderedQty = 5, packedQty = 5 });
            p2.items.Add(new LineItemModel { skuId = "F4KIM", nameMs = "Modul Aktiviti - Kimia (T4)", nameZh = "中四 化学作业", unitPrice = 16.90, orderedQty = 1, packedQty = 1 });
            p2.items.Add(new LineItemModel { skuId = "F4AM1", nameMs = "Matematik Tambahan (1) (T4)", nameZh = "中四 高数(1)", unitPrice = 13.90, orderedQty = 1, packedQty = 1 });

            o.parcels.Add(p1);
            o.parcels.Add(p2);
            o.totalPacked = 9.60 + 15.90 + 11.90 + 10.60 + 14.00 + 16.90 + 13.90;
            return o;
        }

        private void SetStatus(string msg)
        {
            _lblStatusBar.Text = msg;
        }
    }
}
