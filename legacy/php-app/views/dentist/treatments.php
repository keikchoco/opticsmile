<?php
require_once "../app/models/Treatment.php";
$list = Treatment::forDentist($_SESSION['user']['id']);
?>

<h2 class="text-xl font-bold mb-4">My Treatments</h2>

<?php foreach($list as $t): ?>
<div class="bg-white p-4 shadow rounded mb-3">
    <b><?= $t['patient'] ?></b><br>
    Diagnosis: <?= $t['diagnosis'] ?><br>
    Procedure: <?= $t['procedure_name'] ?>
</div>
<?php endforeach ?>
