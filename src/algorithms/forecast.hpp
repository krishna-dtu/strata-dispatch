#pragma once
#include "models/domain.hpp"
namespace strata {
Prediction predict(const std::vector<Reading> &history);
void evaluate(const std::vector<Reading> &cycle, Errors &regression, Errors &moving);
double urgency(double fill, double hourlyRate);
} // namespace strata
