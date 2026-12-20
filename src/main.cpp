#include "controllers/live.hpp"
#include <crow.h>
#include <filesystem>
#include <fstream>
#include <iostream>
#include <mutex>
#include <sstream>
#ifdef _WIN32
#include <shellapi.h>
#endif
namespace fs = std::filesystem;
using namespace strata;
using Request = crow::request;
using Response = crow::response;
namespace {
struct Options {
    int port = 8080;
    string db = "data/strata.db", web = "web";
    bool demo = true, open = false;
    Options(int argc, char **argv) {
        for (int i = 1; i < argc; ++i) {
            string arg = argv[i];
            auto value = [&]() -> string {
                if (++i >= argc)
                    throw std::runtime_error("Missing value for " + arg);
                return argv[i];
            };
            if (arg == "--port") {
                auto portText = value();
                if (portText.empty() || portText.find_first_not_of("0123456789") != string::npos)
                    throw std::runtime_error("Invalid port");
                port = std::stoi(portText);
                if (port < 1 || port > 65535)
                    throw std::runtime_error("Invalid port");
            } else if (arg == "--db")
                db = value();
            else if (arg == "--web")
                web = value();
            else if (arg == "--empty")
                demo = false;
            else if (arg == "--open")
                open = true;
            else
                throw std::runtime_error("Options: --port N --db PATH --web PATH --empty --open");
        }
    }
};
string cookie(const Request &req) {
    std::istringstream jar(req.get_header_value("Cookie"));
    string item;
    while (std::getline(jar, item, ';')) {
        size_t first = item.find_first_not_of(" \t");
        if (first != string::npos && item.compare(first, 7, "strata=") == 0)
            return item.substr(first + 7);
    }
    return {};
}
bool validHost(const Request &req, int port, bool ws = false) {
    auto host = req.get_header_value("Host"), origin = req.get_header_value("Origin");
    string suffix = port == 80 ? "" : ":" + std::to_string(port);
    return (host == "127.0.0.1" + suffix || host == "localhost" + suffix) &&
           ((!ws && origin.empty()) || origin == "http://" + host);
}
Response secure(Response res) {
    res.set_header("Cache-Control", "no-store");
    res.set_header("X-Content-Type-Options", "nosniff");
    res.set_header("Referrer-Policy", "no-referrer");
    res.set_header("X-Frame-Options", "DENY");
    res.set_header("Content-Security-Policy",
                   "default-src 'self'; connect-src 'self' ws://127.0.0.1:* ws://localhost:*; img-src "
                   "'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self'; object-src "
                   "'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");
    return res;
}
Response jsonResponse(int code, const Json &j) {
    Response r(code, j.dump());
    r.set_header("Content-Type", "application/json; charset=utf-8");
    return secure(std::move(r));
}
Json parse(const Request &req) {
    if (req.method == crow::HTTPMethod::Get)
        return Json::object();
    require(req.get_header_value("X-Strata") == "1", 403, "Missing request header");
    require(req.body.size() <= 16384, 413, "Request too large");
    auto type = req.get_header_value("Content-Type");
    require(type.substr(0, type.find(';')) == "application/json", 415, "Send application/json");
    if (req.body.empty())
        return Json::object();
    try {
        auto j = Json::parse(req.body, [](int depth, Json::parse_event_t, Json &) {
            require(depth < 6, 400, "JSON too deeply nested");
            return true;
        });
        require(j.is_object(), 400, "Expected a JSON object");
        return j;
    } catch (const Json::exception &) {
        throw Error(400, "Malformed JSON");
    }
}
class Files {
    std::map<string, std::pair<string, string>> assets_;

  public:
    explicit Files(const string &root) {
        for (const string &name :
             {"index.html", "app.js", "style.css", "mark.svg", "vendor/leaflet.js", "vendor/leaflet.css",
              "vendor/chart.umd.min.js", "vendor/inter.woff2"}) {
            auto file = fs::u8path(root) / name;
            std::ifstream stream(file, std::ios::binary);
            if (!stream)
                throw std::runtime_error("Cannot open " + file.string() +
                                         ". Run from the project directory.");
            string ext = file.extension().string();
            string type = ext == ".html"    ? "text/html; charset=utf-8"
                          : ext == ".css"   ? "text/css"
                          : ext == ".js"    ? "text/javascript"
                          : ext == ".woff2" ? "font/woff2"
                                            : "image/svg+xml";
            assets_.emplace(name,
                            std::make_pair(type, string(std::istreambuf_iterator<char>(stream), {})));
        }
    }
    Response get(const string &name) const {
        auto entry = assets_.find(name);
        if (entry == assets_.end())
            return secure(Response(404));
        Response res(entry->second.second);
        res.set_header("Content-Type", entry->second.first);
        return secure(std::move(res));
    }
};
} // namespace
int main(int argc, char **argv) {
    try {
        Options opt(argc, argv);
        Files web(opt.web);
        auto parent = fs::u8path(opt.db).parent_path();
        if (!parent.empty())
            fs::create_directories(parent);
        Database db(opt.db);
        db.initialize(opt.demo);
        Api api(db);
        std::mutex mutex;
        Live events;
        crow::SimpleApp app;
        CROW_ROUTE(app, "/")([&](const Request &req) {
            return validHost(req, opt.port) ? web.get("index.html") : secure(Response(403));
        });
        CROW_ROUTE(app, "/assets/<path>")([&](const Request &req, string name) {
            return validHost(req, opt.port) ? web.get(name) : secure(Response(403));
        });
        CROW_ROUTE(app, "/api/<path>")
            .methods(crow::HTTPMethod::Get, crow::HTTPMethod::Post, crow::HTTPMethod::Put,
                     crow::HTTPMethod::Delete)([&](const Request &req, string path) {
                try {
                    require(validHost(req, opt.port), 403, "Untrusted origin");
                    auto payload = parse(req);
                    auto result = [&] {
                        std::lock_guard<std::mutex> guard(mutex);
                        auto r = api.handle(crow::method_name(req.method), path, payload, cookie(req));
                        if (r.changed) {
                            // A failed notification cannot undo a committed write.
                            try {
                                events.publish(api, true);
                            } catch (const std::exception &error) {
                                std::cerr << "Event error: " << error.what() << std::endl;
                            }
                        }
                        return r;
                    }();
                    if (!result.download.empty()) {
                        Response r(std::move(result.download));
                        r.set_header("Content-Type", "text/csv; charset=utf-8");
                        r.set_header("Content-Disposition",
                                     "attachment; filename=strata-" + path.substr(7) + ".csv");
                        return secure(std::move(r));
                    }
                    auto r = jsonResponse(result.status, result.data);
                    if (!result.cookie.empty())
                        r.set_header("Set-Cookie", result.cookie);
                    return r;
                } catch (const Error &e) {
                    return jsonResponse(e.status, {{"error", e.what()}});
                } catch (const std::exception &e) {
                    std::cerr << "Request error: " << e.what() << '\n';
                    return jsonResponse(500, {{"error", "Internal error"}});
                }
            });
        CROW_WEBSOCKET_ROUTE(app, "/live")
            .onaccept([&](const Request &req, void **ptr) {
                std::lock_guard<std::mutex> guard(mutex);
                auto token = cookie(req);
                if (!validHost(req, opt.port, true) || !api.active(token) || events.full())
                    return false;
                auto mode = req.url_params.get("stream");
                *ptr = new Subscription{std::move(token), mode && string(mode) == "2"};
                return true;
            })
            .onopen([&](Socket &conn) {
                std::unique_ptr<Subscription> key(static_cast<Subscription *>(conn.userdata()));
                conn.userdata(nullptr);
                std::lock_guard<std::mutex> guard(mutex);
                try {
                    events.join(conn, std::move(*key), api);
                } catch (const std::exception &) {
                    conn.close("Snapshot unavailable", 1011);
                }
            })
            .onmessage([](Socket &conn, const string &, bool) { conn.close("Read only", 1008); })
            .onclose([](Socket &, const string &, uint16_t) {});
        app.tick(std::chrono::milliseconds(250), [&] {
            try {
                std::lock_guard<std::mutex> guard(mutex);
                events.publish(api, api.tick());
            } catch (const std::exception &e) {
                std::cerr << "Simulation error: " << e.what() << '\n';
            }
        });
        app.bindaddr("127.0.0.1")
            .port(static_cast<uint16_t>(opt.port))
            .concurrency(4)
            .websocket_max_payload(512)
            .loglevel(crow::LogLevel::Warning);
        string url = "http://127.0.0.1:" + std::to_string(opt.port) + "/";
        if (!api.code().empty())
            url += "#setup=" + api.code();
        auto server = app.run_async();
        if (app.wait_for_server_start() != std::cv_status::no_timeout ||
            server.wait_for(std::chrono::milliseconds(1)) == std::future_status::ready) {
            app.stop();
            server.get();
            throw std::runtime_error("Cannot start server. Choose another --port.");
        }
        std::cout << "Strata Dispatch | " << url << std::endl;
#ifdef _WIN32
        if (opt.open)
            ShellExecuteA(nullptr, "open", url.c_str(), nullptr, nullptr, SW_SHOWNORMAL);
#endif
        server.get();
        return 0;
    } catch (const std::exception &e) {
        std::cerr << "Startup error: " << e.what() << std::endl;
        return 1;
    }
}
