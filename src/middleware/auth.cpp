#include "middleware/auth.hpp"
#include "middleware/validation.hpp"
#include <array>
#include <fstream>
#include <monocypher.h>
#ifdef _WIN32
#include <windows.h>

#include <bcrypt.h>
#endif
namespace strata {
namespace {
string hex(const uint8_t *bytes, size_t size) {
    constexpr char alphabet[] = "0123456789abcdef";
    string result;
    for (size_t i = 0; i < size; i++) {
        result += alphabet[bytes[i] >> 4];
        result += alphabet[bytes[i] & 15];
    }
    return result;
}
string randomHex(size_t count) {
    std::vector<uint8_t> bytes(count);
#ifdef _WIN32
    if (BCryptGenRandom(nullptr, bytes.data(), static_cast<ULONG>(count),
                        BCRYPT_USE_SYSTEM_PREFERRED_RNG) != 0)
#else
    if (!std::ifstream("/dev/urandom", std::ios::binary)
             .read(reinterpret_cast<char *>(bytes.data()), count))
#endif
        throw std::runtime_error("System randomness unavailable");
    return hex(bytes.data(), count);
}
string derive(const string &password, const string &salt) {
    constexpr uint32_t blocks = 32768;
    std::vector<uint64_t> memory(blocks * 128);
    std::array<uint8_t, 32> hash{};
    crypto_argon2_config config{CRYPTO_ARGON2_ID, blocks, 3, 1};
    crypto_argon2_inputs inputs{reinterpret_cast<const uint8_t *>(password.data()),
                                reinterpret_cast<const uint8_t *>(salt.data()),
                                uint32_t(password.size()), uint32_t(salt.size())};
    crypto_argon2(hash.data(), 32, memory.data(), config, inputs, crypto_argon2_no_extras);
    auto value = hex(hash.data(), hash.size());
    crypto_wipe(hash.data(), hash.size());
    return value;
}
bool sameDigest(const string &a, const string &b) {
    return a.size() == 64 && b.size() == 64 &&
           crypto_verify64(reinterpret_cast<const uint8_t *>(a.data()),
                           reinterpret_cast<const uint8_t *>(b.data())) == 0;
}
} // namespace
Auth::Auth(Database &db) : db_(db) {
    if (db_.rows("SELECT 1 FROM users LIMIT 1").empty())
        setup_ = randomHex(8);
}
void Auth::checkRate() {
    auto now = Clock::now();
    while (!failures_.empty() && failures_.front() + std::chrono::seconds(60) < now)
        failures_.pop_front();
    require(failures_.size() < 8, 429, "Too many failed attempts. Retry in one minute.");
}
Json Auth::login(const Json &body, bool setup, string &token) {
    checkRate();
    fields(body, setup ? std::initializer_list<string>{"name", "password", "code"}
                       : std::initializer_list<string>{"name", "password"});
    auto name = username(body), pass = text(body, "password", 128, setup ? 12 : 1);
    if (setup) {
        require(!setup_.empty(), 409, "Already configured");
        if (text(body, "code", 64) != setup_) {
            failures_.push_back(Clock::now());
            throw Error(403, "Invalid setup code. Check the server window.");
        }
        Transaction tx(db_);
        require(db_.rows("SELECT 1 FROM users LIMIT 1").empty(), 409, "Already configured");
        create({{"name", name}, {"password", pass}, {"role", "admin"}}, true);
        tx.commit();
        setup_.clear();
    }
    auto matches =
        db_.rows("SELECT id,name,role,salt,digest FROM users WHERE name=? AND enabled=1", {name});
    auto digest = derive(pass, matches.empty() ? string(32, '0') : matches[0]["salt"].get<string>());
    if (matches.empty() || !sameDigest(digest, matches[0]["digest"])) {
        failures_.push_back(Clock::now());
        throw Error(401, "Invalid username or password");
    }
    Json user = matches.front();
    user.erase("salt");
    user.erase("digest");
    for (auto it = sessions_.begin(); it != sessions_.end();) {
        if (it->second.expires <= Clock::now())
            it = sessions_.erase(it);
        else
            ++it;
    }
    if (sessions_.size() >= 128)
        sessions_.erase(sessions_.begin());
    token = randomHex(32);
    sessions_[token] = {user, Clock::now() + std::chrono::hours(8)};
    return user;
}
bool Auth::active(const string &token) const {
    auto it = sessions_.find(token);
    return it != sessions_.end() && it->second.expires > Clock::now();
}
Json Auth::current(const string &token) const {
    require(active(token), 401, "Sign in to continue");
    return sessions_.at(token).user;
}
void Auth::invalidate(int id) {
    for (auto it = sessions_.begin(); it != sessions_.end();) {
        if (it->second.user["id"] == id)
            it = sessions_.erase(it);
        else
            ++it;
    }
}
Json Auth::users() {
    return db_.rows("SELECT id,name,role,enabled FROM users ORDER BY id");
}
Json Auth::create(const Json &body, bool first) {
    fields(body, {"name", "password", "role"});
    auto name = username(body), role = choice(body, "role", {"admin", "operator", "viewer"});
    string salt = randomHex(16), hash = derive(text(body, "password", 128, 12), salt);
    int id =
        db_.insert("INSERT INTO users(name,role,salt,digest) VALUES(?,?,?,?)", {name, role, salt, hash});
    if (first)
        db_.rows(
            "INSERT INTO audit(actor,action,hour) SELECT ?,'Created first administrator',hour FROM lab",
            {name});
    return {{"id", id}, {"name", name}, {"role", role}};
}
Json Auth::update(int id, const Json &body, int actor, bool remove) {
    require(id != actor, 409, "You cannot disable or change your own role");
    auto user = db_.one("SELECT id,name,role,enabled FROM users WHERE id=?", {id});
    if (remove)
        user["enabled"] = 0;
    else {
        fields(body, {"role", "enabled", "password"});
        user["role"] = choice(body, "role", {"admin", "operator", "viewer"});
        user["enabled"] = boolean(body, "enabled") ? 1 : 0;
        if (body.contains("password")) {
            auto salt = randomHex(16);
            db_.rows("UPDATE users SET salt=?,digest=? WHERE id=?",
                     {salt, derive(text(body, "password", 128, 12), salt), id});
        }
    }
    db_.rows("UPDATE users SET role=?,enabled=? WHERE id=?", {user["role"], user["enabled"], id});
    invalidate(id);
    return user;
}
void Auth::changePassword(const Json &body, int id) {
    checkRate();
    fields(body, {"current", "password"});
    auto user = db_.one("SELECT salt,digest FROM users WHERE id=?", {id});
    require(body.contains("current") && body.at("current").is_string() &&
                body.at("current").get_ref<const string &>().size() <= 128,
            422, "Invalid current password");
    if (!sameDigest(derive(body.at("current"), user["salt"]), user["digest"])) {
        failures_.push_back(Clock::now());
        throw Error(403, "Current password is incorrect");
    }
    auto salt = randomHex(16);
    db_.rows("UPDATE users SET salt=?,digest=? WHERE id=?",
             {salt, derive(text(body, "password", 128, 12), salt), id});
    invalidate(id);
}
} // namespace strata
