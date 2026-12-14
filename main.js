// Axis configuration
// Each axis is one column of the diagram. 
// bin(d) returns the index of the category a student falls into, or null if the value is missing.
var USAGE_AXIS = {
    title: 'Daily usage',
    categories: ['Low (<4 h)', 'Medium (4–7 h)', 'High (7+ h)'],
    bin: function (d) {
        if (d.usageHours < 4) return 0;
        if (d.usageHours < 7) return 1;
        return 2;
    }
};

var GPA_AXIS = {
    title: 'GPA',
    categories: ['3.5+', '3.0–3.5', 'Under 3.0'],
    bin: function (d) {
        if (d.gpa === null) return null;
        if (d.gpa >= 3.5) return 0;
        if (d.gpa >= 3.0) return 1;
        return 2;
    }
};

// Choices for the middle column (picked with the "Middle column" dropdown)
var MIDDLE_AXES = {
    sleepQuality: {
        title: 'Sleep quality',
        categories: ['Good (4–5)', 'Fair (3)', 'Poor (1–2)'],
        bin: function (d) {
            if (d.sleepQuality >= 4) return 0;
            if (d.sleepQuality === 3) return 1;
            return 2;
        }
    },
    sleepHours: {
        title: 'Sleep per night',
        categories: ['7+ h', '6–7 h', 'Under 6 h'],
        bin: function (d) {
            if (d.sleepHours >= 7) return 0;
            if (d.sleepHours >= 6) return 1;
            return 2;
        }
    },
    stress: {
        title: 'Perceived stress',
        categories: ['Low (0–13)', 'Moderate (14–26)', 'High (27–40)'],
        bin: function (d) {
            if (d.stress === null) return null;
            if (d.stress <= 13) return 0;
            if (d.stress <= 26) return 1;
            return 2;
        }
    },
    mentalHealth: {
        title: 'Mental health index',
        categories: ['Higher (80+)', 'Middle (65–79)', 'Lower (<65)'],
        bin: function (d) {
            if (d.mentalHealth >= 80) return 0;
            if (d.mentalHealth >= 65) return 1;
            return 2;
        }
    }
};

// The current columns, left to right
var AXES = [USAGE_AXIS, MIDDLE_AXES.sleepQuality, GPA_AXIS];

// Ribbons are colored by usage level
var usageColors = ['#F4CF6B', '#E57F3A', '#7F1F36'];
var usageNames = ['Low usage', 'Medium usage', 'High usage'];

// Layout parameters
var svg = d3.select('#alluvial');
var svgWidth = +svg.attr('width');
var svgHeight = +svg.attr('height');

var padding = { t: 40, r: 150, b: 10, l: 150 };
var chartWidth = svgWidth - padding.l - padding.r;
var chartHeight = svgHeight - padding.t - padding.b;

var nodeWidth = 24;
var nodePadding = 14;
var duration = 750;

// Spaces the axes evenly across the chart
var xScale = d3.scaleLinear()
    .domain([0, AXES.length - 1])
    .range([0, chartWidth - nodeWidth]);

var labelBoxWidth = 118;
var labelBoxHeight = 34;

var chartG = svg.append('g')
    .attr('transform', 'translate(' + [padding.l, padding.t] + ')');

// Layers so ribbons are always drawn behind boxes and labels
var ribbonLayer = chartG.append('g').attr('class', 'ribbons');
var nodeLayer = chartG.append('g').attr('class', 'nodes');

// Message shown when the filters leave no students
var emptyMessage = chartG.append('text')
    .attr('class', 'empty-message')
    .attr('x', chartWidth / 2)
    .attr('y', chartHeight / 2)
    .attr('display', 'none')
    .text('No students match these filters');

// Tooltip, hidden until a ribbon is hovered over
var tooltip = d3.select('body').append('div')
    .attr('class', 'tooltip');


// Data preprocessing
// Converts each CSV row to numbers; blank values become null
function dataPreprocessor(row) {
    return {
        id: row.Student_ID,
        usageHours: +row.Daily_Usage_Hours,
        sleepQuality: +row.Sleep_Quality_Score,
        sleepHours: +row.Sleep_Duration_Hours,
        stress: row.Perceived_Stress_Score === '' ? null : +row.Perceived_Stress_Score,
        mentalHealth: +row.Mental_Health_Index,
        gpa: row.Academic_Performance_GPA === '' ? null : +row.Academic_Performance_GPA,
        platform: row.Primary_Platform,
        lateNight: row.Late_Night_Usage === 'True',
        academicLevel: row.Academic_Level
    };
}


// Filters
var allStudents;

// Applies the dropdown choices and redraws the chart
function onFilterChanged() {
    var middle = d3.select('#middleSelect').property('value');
    var platform = d3.select('#platformSelect').property('value');
    var lateNight = d3.select('#lateNightSelect').property('value');
    var level = d3.select('#levelSelect').property('value');

    AXES[1] = MIDDLE_AXES[middle];

    var filtered = allStudents.filter(function (d) {
        if (platform !== 'all' && d.platform !== platform) return false;
        if (lateNight === 'yes' && !d.lateNight) return false;
        if (lateNight === 'no' && d.lateNight) return false;
        if (level !== 'all' && d.academicLevel !== level) return false;
        return true;
    });

    drawAlluvial(computeLayout(filtered));
}

// Puts every dropdown back to its first option
function resetFilters() {
    d3.selectAll('#controls select').property('selectedIndex', 0);
    onFilterChanged();
}


// Layout
// Groups students by their category on every axis
function computeLayout(students) {
    // Count students per combination, skipping those with missing values
    var counts = {};
    var total = 0;
    for (var s = 0; s < students.length; s++) {
        var cats = AXES.map(function (axis) { return axis.bin(students[s]); });
        if (cats.indexOf(null) !== -1) continue;

        var key = cats.join('-');
        if (counts[key] === undefined) counts[key] = 0;
        counts[key] += 1;
        total += 1;
    }

    // Turn the counts into an array of ribbon objects
    var ribbons = [];
    for (var ribbonKey in counts) {
        ribbons.push({
            key: ribbonKey,
            cats: ribbonKey.split('-').map(Number),
            count: counts[ribbonKey],
            percent: counts[ribbonKey] / total,
            y0: [],
            y1: []
        });
    }

    // Pixels per student, after leaving room for the gaps between boxes
    var maxCategories = d3.max(AXES, function (a) { return a.categories.length; });
    var k = total > 0 ? (chartHeight - nodePadding * (maxCategories - 1)) / total : 0;

    // Position the boxes on each axis and stack the ribbons inside them
    var nodes = [];

    AXES.forEach(function (axis, i) {
        var y = 0;

        axis.categories.forEach(function (label, j) {
            var inNode = ribbons.filter(function (r) { return r.cats[i] === j; });

            // Order ribbons so colors stay together and fewer cross
            var sortAxes = d3.range(AXES.length).filter(function (a) { return a !== i; });
            inNode.sort(function (a, b) {
                for (var t = 0; t < sortAxes.length; t++) {
                    var diff = a.cats[sortAxes[t]] - b.cats[sortAxes[t]];
                    if (diff !== 0) return diff;
                }
                return 0;
            });

            var count = 0;
            for (var c = 0; c < inNode.length; c++) {
                count += inNode[c].count;
            }
            var node = {
                key: i + '-' + j,
                axis: i,
                label: label,
                count: count,
                percent: total > 0 ? count / total : 0,
                x: xScale(i),
                y0: y,
                y1: y + count * k
            };
            nodes.push(node);

            var sliceY = node.y0;
            inNode.forEach(function (r) {
                r.y0[i] = sliceY;
                r.y1[i] = sliceY + r.count * k;
                sliceY = r.y1[i];
            });

            if (count > 0) y = node.y1 + nodePadding;
        });
    });

    return { total: total, nodes: nodes, ribbons: ribbons };
}

// Builds the SVG path for one ribbon
function ribbonPath(r) {
    var n = AXES.length;

    // Top edge
    var d = 'M' + (xScale(0) + nodeWidth) + ',' + r.y0[0];
    for (var i = 0; i < n - 1; i++) {
        var xa = xScale(i) + nodeWidth;
        var xb = xScale(i + 1);
        var xm = (xa + xb) / 2;
        d += ' C' + xm + ',' + r.y0[i] + ' ' + xm + ',' + r.y0[i + 1] + ' ' + xb + ',' + r.y0[i + 1];
        if (i + 1 < n - 1) d += ' L' + (xb + nodeWidth) + ',' + r.y0[i + 1];
    }

    // Bottom edge
    d += ' L' + xScale(n - 1) + ',' + r.y1[n - 1];
    for (var j = n - 1; j > 0; j--) {
        var xr = xScale(j);
        var xl = xScale(j - 1) + nodeWidth;
        var xm2 = (xl + xr) / 2;
        if (j < n - 1) d += ' L' + xr + ',' + r.y1[j];
        d += ' C' + xm2 + ',' + r.y1[j] + ' ' + xm2 + ',' + r.y1[j - 1] + ' ' + xl + ',' + r.y1[j - 1];
    }

    return d + ' Z';
}


// Drawing
// Label text for a box
function countText(d) {
    return d.count.toLocaleString() + ' (' + percentText(d.percent) + ')';
}

function percentText(p) {
    return p > 0 && p < 0.01 ? '<1%' : Math.round(p * 100) + '%';
}

// On hover, highlight the ribbon and describe it in the tooltip
function onRibbonOver(d) {
    ribbonLayer.classed('hovering', true);
    d3.select(this).classed('hovered', true);

    tooltip.html('');
    tooltip.append('div')
        .attr('class', 'tooltip-count')
        .text(d.count.toLocaleString() + (d.count === 1 ? ' student' : ' students') +
            ' (' + percentText(d.percent) + ' of those shown)');
    AXES.forEach(function (axis, i) {
        tooltip.append('div').text(axis.title + ': ' + axis.categories[d.cats[i]]);
    });

    onRibbonMove();
    tooltip.style('opacity', 1);
}

// Keeps the tooltip next to the mouse
function onRibbonMove() {
    tooltip
        .style('left', (d3.event.pageX + 12) + 'px')
        .style('top', (d3.event.pageY + 12) + 'px');
}

// Hides the tooltip and clears the highlight
function onRibbonOut() {
    ribbonLayer.classed('hovering', false);
    d3.select(this).classed('hovered', false);
    tooltip.style('opacity', 0);
}

// Draws or updates the whole chart from the computed layout
function drawAlluvial(layout) {
    emptyMessage.attr('display', layout.total === 0 ? null : 'none');

    // Axis titles
    var titles = chartG.selectAll('.axis-title')
        .data(AXES);

    titles.enter()
        .append('text')
        .attr('class', 'axis-title')
        .attr('y', -16)
        .merge(titles)
        .attr('x', function (d, i) { return xScale(i) + nodeWidth / 2; })
        .text(function (d) { return d.title; });

    titles.exit().remove();

    // Ribbon animation
    var ribbons = ribbonLayer.selectAll('.ribbon')
        .data(layout.ribbons, function (d) { return d.key; });

    var ribbonsEnter = ribbons.enter()
        .append('path')
        .attr('class', 'ribbon')
        .attr('d', ribbonPath)
        .attr('fill', function (d) { return usageColors[d.cats[0]]; })
        .style('opacity', 0)
        .on('mouseover', onRibbonOver)
        .on('mousemove', onRibbonMove)
        .on('mouseout', onRibbonOut);

    ribbonsEnter.merge(ribbons)
        .transition()
        .duration(duration)
        .attr('d', ribbonPath)
        .style('opacity', 1);

    ribbons.exit()
        .style('pointer-events', 'none')
        .transition()
        .duration(duration)
        .style('opacity', 0)
        .remove();

    // Category boxes
    var nodes = nodeLayer.selectAll('.node')
        .data(layout.nodes, function (d) { return d.key; });

    var nodesEnter = nodes.enter()
        .append('g')
        .attr('class', 'node');

    nodesEnter.append('rect')
        .attr('class', 'node-box')
        .attr('x', function (d) { return d.x; })
        .attr('width', nodeWidth);

    var labelEnter = nodesEnter.append('g').attr('class', 'label');
    labelEnter.append('rect')
        .attr('class', 'label-bg')
        .attr('x', -4)
        .attr('y', -14)
        .attr('width', labelBoxWidth)
        .attr('height', labelBoxHeight);
    labelEnter.append('text')
        .attr('class', 'node-label name')
        .attr('y', 0);
    labelEnter.append('text')
        .attr('class', 'node-label count')
        .attr('y', 14);

    nodes.exit().remove();

    var nodeGroups = nodesEnter.merge(nodes);

    // Hide boxes and labels for empty categories
    nodeGroups.attr('display', function (d) { return d.count > 0 ? null : 'none'; });

    nodeGroups.select('.node-box')
        .transition()
        .duration(duration)
        .attr('y', function (d) { return d.y0; })
        .attr('height', function (d) { return Math.max(0, d.y1 - d.y0); });

    var lastAxis = AXES.length - 1;

    // First-axis labels sit to the left of their box, all others to the right
    function labelAnchor(d) { return d.axis === 0 ? 'end' : 'start'; }

    nodeGroups.select('.name')
        .attr('text-anchor', labelAnchor)
        .text(function (d) { return d.label; });

    nodeGroups.select('.count')
        .attr('text-anchor', labelAnchor)
        .text(countText);

    // Only middle labels sit on top of ribbons, so only they need a background
    nodeGroups.select('.label-bg')
        .attr('display', function (d) {
            return d.axis > 0 && d.axis < lastAxis ? null : 'none';
        });

    nodeGroups.select('.label')
        .transition()
        .duration(duration)
        .attr('transform', function (d) {
            var x = d.axis === 0 ? d.x - 8 : d.x + nodeWidth + 8;
            var y = (d.y0 + d.y1) / 2 - 6;
            return 'translate(' + x + ',' + y + ')';
        });
}


// Legend
var legendItems = d3.select('#legend')
    .selectAll('.legend-item')
    .data(usageNames)
    .enter()
    .append('div')
    .attr('class', 'legend-item');

legendItems.append('div')
    .attr('class', 'legend-swatch')
    .style('background', function (d, i) { return usageColors[i]; });

legendItems.append('span')
    .text(function (d) { return d; });


// Load data and draw
d3.csv('Social_media_impact_on_life.csv', dataPreprocessor).then(function (data) {
    allStudents = data;
    onFilterChanged();
});
