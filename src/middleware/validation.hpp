#pragma once
#include "models/domain.hpp"
#include <cctype>
#include <limits>
namespace strata {
inline void fields(const Json &j, std::initializer_list<string> allowed) {
    require(j.is_object(), 400, "Expected a JSON object");
    for (auto i = j.begin(); i != j.end(); ++i)
        require(std::find(allowed.begin(), allowed.end(), i.key()) != allowed.end(), 422,
                "Unexpected field");
}
inline string text(const Json &j, const string &key, size_t max = 64, size_t min = 1) {
    require(j.contains(key) && j.at(key).is_string(), 422, "Expected text for " + key);
    const auto value = j.at(key).get<string>();
    require(
        value.size() >= min && value.size() <= max && value.find_first_not_of(" ") != string::npos &&
            std::none_of(value.begin(), value.end(), [](unsigned char c) { return c < 32 || c == 127; }),
        422, "Invalid " + key);
    if (key != "password")
        require(value.front() != ' ' && value.back() != ' ', 422, "Trim spaces in " + key);
    return value;
}
inline string choice(const Json &j, const string &key, std::initializer_list<string> allowed) {
    string value = text(j, key);
    require(std::find(allowed.begin(), allowed.end(), value) != allowed.end(), 422, "Invalid " + key);
    return value;
}
inline double number(const Json &j, const string &key, double lo, double hi) {
    require(j.contains(key) && j.at(key).is_number(), 422, "Expected number for " + key);
    double value = j.at(key);
    require(std::isfinite(value) && value >= lo && value <= hi, 422, "Out of range: " + key);
    return value;
}
inline int integer(const Json &j, const string &key, int lo = 1,
                   int hi = std::numeric_limits<int>::max()) {
    require(j.contains(key) && j.at(key).is_number_integer(), 422, "Expected integer for " + key);
    return int(number(j, key, lo, hi));
}
inline bool boolean(const Json &j, const string &key) {
    require(j.contains(key) && j.at(key).is_boolean(), 422, "Expected true or false for " + key);
    return j.at(key);
}
inline string username(const Json &j) {
    auto s = text(j, "name", 32, 3);
    for (unsigned char c : s)
        require(std::isalnum(c) || c == '_' || c == '-' || c == '.', 422,
                "Use letters, digits, dots, underscores or dashes");
    return s;
}
} // namespace strata
